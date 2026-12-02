import { useEffect, useRef, useState } from "react";
import {
  ArrowLeft, ArrowRight, Check, ChevronDown, FileText, HeartPulse, LoaderCircle,
  MessageCircle, Paperclip, Plus, Send, ShieldCheck, Sparkles, Trash2, Upload,
} from "lucide-react";

const API_URL = import.meta.env.VITE_API_URL || "http://127.0.0.1:5000";
const suggestions = [
  "What does my policy cover?",
  "What are the exclusions?",
  "Can I claim hospitalization expenses?",
  "What is my maximum coverage?",
];

async function request(path, options) {
  const response = await fetch(`${API_URL}${path}`, options);
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "Something went wrong. Please try again.");
  return data;
}

function Logo({ small = false }) {
  return (
    <div className="flex items-center gap-2.5">
      <div className={`${small ? "h-9 w-9" : "h-10 w-10"} flex items-center justify-center rounded-xl bg-blue-600 text-white shadow-lg shadow-blue-600/20`}>
        <HeartPulse size={small ? 19 : 21} strokeWidth={2.2} />
      </div>
      <span className="text-[17px] font-bold tracking-tight text-slate-900">Insure<span className="text-blue-600">AI</span></span>
    </div>
  );
}

function Citation({ citation, index }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="overflow-hidden rounded-xl border border-blue-100 bg-white">
      <button onClick={() => setOpen(!open)} className="flex w-full items-center justify-between gap-3 px-3.5 py-3 text-left hover:bg-blue-50/60">
        <span className="flex items-center gap-2 text-sm font-semibold text-slate-700">
          <FileText size={15} className="text-blue-600" /> Source {index + 1} <span className="font-normal text-slate-500">· PDF page {citation.page}</span>
        </span>
        <ChevronDown size={16} className={`text-slate-400 transition-transform ${open ? "rotate-180" : ""}`} />
      </button>
      {open && (
        <div className="border-t border-blue-100 px-3.5 py-3">
          <p className="mb-1.5 text-[11px] font-bold uppercase tracking-wider text-blue-700">Policy clause / supporting text</p>
          <p className="whitespace-pre-wrap text-xs leading-5 text-slate-600">{citation.quote}</p>
        </div>
      )}
    </div>
  );
}

function Message({ message }) {
  const isUser = message.role === "user";
  return (
    <div className={`flex gap-3 ${isUser ? "flex-row-reverse" : ""}`}>
      {!isUser && <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-blue-600 text-white"><Sparkles size={16} /></div>}
      <div className={`max-w-[min(88%,680px)] ${isUser ? "rounded-2xl rounded-tr-md bg-blue-600 px-4 py-3 text-white" : "min-w-0 flex-1"}`}>
        <div className={`whitespace-pre-wrap text-sm leading-6 ${isUser ? "" : "text-slate-700"}`}>{message.content}</div>
        {message.citations?.length > 0 && (
          <div className="mt-3 space-y-2">
            {message.citations.map((citation, index) => <Citation key={`${citation.page}-${index}`} citation={citation} index={index} />)}
          </div>
        )}
        {!isUser && <p className="mt-2 text-[10px] leading-4 text-slate-400">Based only on your uploaded policy · Not a guarantee of claim approval</p>}
      </div>
    </div>
  );
}

export default function App() {
  const [policy, setPolicy] = useState(null);
  const [messages, setMessages] = useState([]);
  const [question, setQuestion] = useState("");
  const [loading, setLoading] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");
  const [view, setView] = useState("welcome");
  const inputRef = useRef(null);
  const endRef = useRef(null);
  const fileRef = useRef(null);

  useEffect(() => {
    request("/policy").then(({ policy: saved }) => {
      if (saved) {
        setPolicy(saved);
        setView("overview");
      }
    }).catch(() => {});
  }, []);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages, loading]);

  async function uploadFile(file) {
    if (!file) return;
    setError("");
    if (file.type !== "application/pdf" && !file.name.toLowerCase().endsWith(".pdf")) {
      setError("Please select a PDF file.");
      return;
    }
    setUploading(true);
    const form = new FormData();
    form.append("file", file);
    try {
      const result = await request("/upload", { method: "POST", body: form });
      setPolicy(result.policy);
      setMessages([]);
      setView("overview");
    } catch (err) {
      setError(err.message);
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  async function removePolicy() {
    setError("");
    try {
      await request("/policy", { method: "DELETE" });
      setPolicy(null);
      setMessages([]);
      setView("welcome");
    } catch (err) {
      setError(err.message);
    }
  }

  async function ask(value = question) {
    const text = value.trim();
    if (!text || loading) return;
    const priorMessages = messages;
    setMessages((current) => [...current, { role: "user", content: text }]);
    setQuestion("");
    setLoading(true);
    setError("");
    try {
      const result = await request("/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          question: text,
          history: priorMessages.map(({ role, content }) => ({ role, content })),
        }),
      });
      setMessages((current) => [...current, {
        role: "assistant",
        content: result.answer,
        citations: result.citations,
        status: result.status,
      }]);
    } catch (err) {
      setMessages((current) => current.slice(0, -1));
      setQuestion(text);
      setError(err.message);
    } finally {
      setLoading(false);
      inputRef.current?.focus();
    }
  }

  const filePicker = <input ref={fileRef} type="file" accept=".pdf,application/pdf" className="hidden" onChange={(event) => uploadFile(event.target.files?.[0])} />;

  if (view === "welcome") {
    return (
      <main className="relative flex min-h-screen flex-col overflow-hidden bg-[#f8fafc]">
        {filePicker}
        <div className="pointer-events-none absolute -right-36 -top-32 h-[540px] w-[540px] rounded-full bg-blue-100/55 blur-3xl" />
        <header className="relative mx-auto flex w-full max-w-7xl items-center justify-between px-6 py-6 lg:px-12">
          <Logo />
          <div className="flex items-center gap-2 rounded-full border border-slate-200 bg-white/80 px-3.5 py-2 text-xs font-medium text-slate-500"><ShieldCheck size={15} className="text-emerald-500" /> Private by design</div>
        </header>
        <section className="relative mx-auto flex w-full max-w-7xl flex-1 flex-col items-center justify-center px-6 pb-20 pt-10 text-center">
          <div className="mb-7 inline-flex items-center gap-2 rounded-full border border-blue-100 bg-white px-3.5 py-2 text-xs font-semibold text-blue-700 shadow-sm"><Sparkles size={14} /> Your policy, made clear</div>
          <h1 className="max-w-3xl text-5xl font-bold leading-[1.08] tracking-[-0.045em] text-slate-900 sm:text-6xl lg:text-[72px]">Understand Your<br /><span className="text-blue-600">Insurance Policy.</span></h1>
          <p className="mt-6 max-w-xl text-base leading-7 text-slate-500 sm:text-lg">Get clear, thoughtful answers about your health coverage. Ask anything and see exactly where your policy says it.</p>
          <button onClick={() => fileRef.current?.click()} disabled={uploading} className="mt-9 inline-flex min-w-56 items-center justify-center gap-2.5 rounded-xl bg-blue-600 px-6 py-4 text-sm font-semibold text-white shadow-xl shadow-blue-600/20 transition hover:-translate-y-0.5 hover:bg-blue-700 disabled:opacity-70">
            {uploading ? <LoaderCircle size={18} className="animate-spin" /> : <Upload size={18} />}
            {uploading ? "Reading your policy…" : "Upload your policy"}
          </button>
          <p className="mt-3 text-xs text-slate-400">PDF only · Up to 25 MB · One policy at a time</p>
          {error && <p role="alert" className="mt-4 max-w-md rounded-lg bg-red-50 px-4 py-2.5 text-sm text-red-600">{error}</p>}
          <div className="mt-16 grid w-full max-w-3xl grid-cols-1 gap-3 text-left sm:grid-cols-3">
            {[["Ask in plain language", "No insurance jargon required."], ["Grounded in your policy", "Answers cite original page numbers."], ["Local file storage", "Policy and index stay on this server."]].map(([title, detail], i) => (
              <div key={title} className="rounded-2xl border border-slate-200/80 bg-white/75 p-4">
                <div className="mb-3 flex h-8 w-8 items-center justify-center rounded-lg bg-blue-50 text-blue-600">{[<MessageCircle size={16} />, <FileText size={16} />, <ShieldCheck size={16} />][i]}</div>
                <p className="text-sm font-semibold text-slate-800">{title}</p><p className="mt-1 text-xs leading-5 text-slate-500">{detail}</p>
              </div>
            ))}
          </div>
        </section>
        <footer className="relative px-6 py-5 text-center text-[11px] text-slate-400">InsureAI explains policy documents, not insurance decisions. Always confirm coverage with your insurer.</footer>
      </main>
    );
  }

  if (view === "overview") {
    return (
      <main className="min-h-screen bg-[#f8fafc]">
        {filePicker}
        <header className="mx-auto flex max-w-6xl items-center justify-between px-6 py-6"><Logo /><button onClick={removePolicy} className="inline-flex items-center gap-2 rounded-lg px-3 py-2 text-sm text-slate-500 hover:bg-red-50 hover:text-red-600"><Trash2 size={15} /> Remove policy</button></header>
        <section className="mx-auto flex max-w-6xl flex-col items-center px-6 pb-20 pt-16 text-center">
          <div className="mb-5 flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600"><Check size={26} /></div>
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-emerald-600">Policy ready</p>
          <h1 className="mt-3 text-3xl font-bold tracking-tight text-slate-900">Your policy is ready to explore.</h1>
          <p className="mt-3 max-w-lg text-sm leading-6 text-slate-500">Ask questions about coverage, exclusions, waiting periods, or claims. Answers are based on the document you uploaded.</p>
          <div className="mt-9 w-full max-w-xl rounded-2xl border border-slate-200 bg-white p-5 text-left shadow-sm">
            <div className="flex items-center gap-4">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-600"><FileText size={22} /></div>
              <div className="min-w-0 flex-1"><p className="truncate text-sm font-semibold text-slate-800">{policy?.name}</p><p className="mt-1 text-xs text-slate-400">{policy?.pages} {policy?.pages === 1 ? "page" : "pages"} · PDF document</p></div>
              <span className="flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-700"><span className="h-1.5 w-1.5 rounded-full bg-emerald-500" /> Processed</span>
            </div>
            <div className="mt-5 flex flex-col-reverse gap-2 border-t border-slate-100 pt-4 sm:flex-row sm:items-center sm:justify-between">
              <button onClick={() => fileRef.current?.click()} className="inline-flex items-center justify-center gap-2 rounded-lg px-3 py-2 text-xs font-medium text-slate-500 hover:bg-slate-50"><Upload size={14} /> Replace policy</button>
              <button onClick={() => { setView("chat"); setTimeout(() => inputRef.current?.focus(), 0); }} className="inline-flex items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700">Open AI assistant <ArrowRight size={16} /></button>
            </div>
          </div>
          {error && <p role="alert" className="mt-4 rounded-lg bg-red-50 px-4 py-2.5 text-sm text-red-600">{error}</p>}
        </section>
      </main>
    );
  }

  return (
    <main className="flex h-[100dvh] flex-col bg-[#f8fafc]">
      {filePicker}
      <header className="shrink-0 border-b border-slate-200/80 bg-white">
        <div className="mx-auto flex h-[68px] max-w-5xl items-center justify-between px-5 sm:px-8">
          <div className="flex items-center gap-3"><button onClick={() => setView("overview")} aria-label="Back to policy overview" className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100"><ArrowLeft size={18} /></button><Logo small /><div className="hidden h-7 w-px bg-slate-200 sm:block" /><div className="hidden min-w-0 sm:block"><p className="max-w-48 truncate text-xs font-semibold text-slate-700">{policy?.name}</p><p className="text-[10px] text-slate-400">Your policy assistant</p></div></div>
          <button onClick={removePolicy} title="Remove policy" aria-label="Remove policy" className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-400 hover:bg-red-50 hover:text-red-600"><Trash2 size={16} /></button>
        </div>
      </header>
      <section className="mx-auto flex w-full max-w-4xl flex-1 flex-col overflow-hidden px-4 sm:px-8">
        <div className="flex-1 overflow-y-auto py-7">
          {messages.length === 0 ? (
            <div className="flex min-h-full flex-col items-center justify-center py-10 text-center">
              <div className="mb-5 flex h-14 w-14 items-center justify-center rounded-2xl bg-blue-600 text-white shadow-lg shadow-blue-600/20"><Sparkles size={25} /></div>
              <p className="text-xs font-bold uppercase tracking-[0.16em] text-blue-600">Your policy assistant</p>
              <h1 className="mt-2 text-2xl font-bold tracking-tight text-slate-900">What would you like to know?</h1>
              <p className="mt-2 max-w-md text-sm leading-6 text-slate-500">I’ll look through your policy and explain what it says, with page references to check for yourself.</p>
              <div className="mt-8 grid w-full max-w-2xl grid-cols-1 gap-2 sm:grid-cols-2">
                {suggestions.map((suggestion) => <button key={suggestion} onClick={() => ask(suggestion)} disabled={loading} className="group flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3.5 text-left text-sm text-slate-600 transition hover:border-blue-200 hover:bg-blue-50/50 hover:text-blue-700"><span>{suggestion}</span><ArrowRight size={15} className="shrink-0 text-slate-300 transition group-hover:translate-x-0.5 group-hover:text-blue-500" /></button>)}
              </div>
            </div>
          ) : <div className="space-y-7">{messages.map((message, index) => <Message key={index} message={message} />)}{loading && <div className="flex items-center gap-3"><div className="flex h-8 w-8 items-center justify-center rounded-xl bg-blue-600 text-white"><Sparkles size={16} /></div><div className="flex items-center gap-2 rounded-xl bg-white px-4 py-3 text-sm text-slate-500 shadow-sm"><LoaderCircle size={15} className="animate-spin text-blue-600" /> Checking your policy…</div></div>}<div ref={endRef} /></div>}
        </div>
        <div className="shrink-0 pb-4 pt-2">
          {error && <p role="alert" className="mb-2 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-600">{error}</p>}
          <form onSubmit={(event) => { event.preventDefault(); ask(); }} className="flex items-end gap-2 rounded-2xl border border-slate-200 bg-white p-2 shadow-sm focus-within:border-blue-300 focus-within:ring-4 focus-within:ring-blue-50">
            <div className="hidden h-10 w-10 shrink-0 items-center justify-center rounded-xl text-slate-300 sm:flex"><Paperclip size={17} /></div>
            <textarea ref={inputRef} rows="1" value={question} onChange={(event) => setQuestion(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter" && !event.shiftKey) { event.preventDefault(); ask(); } }} placeholder="Ask a question about your policy…" maxLength={2000} className="max-h-32 min-h-10 flex-1 resize-none bg-transparent px-2 py-2.5 text-sm text-slate-800 outline-none placeholder:text-slate-400" />
            <button type="submit" disabled={!question.trim() || loading} aria-label="Send message" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-600 text-white transition hover:bg-blue-700 disabled:bg-slate-100 disabled:text-slate-400"><Send size={17} /></button>
          </form>
          <p className="mt-2 text-center text-[10px] text-slate-400">Answers are based on the uploaded policy and aren’t a guarantee of claim approval. Press Enter to send.</p>
        </div>
      </section>
    </main>
  );
}
