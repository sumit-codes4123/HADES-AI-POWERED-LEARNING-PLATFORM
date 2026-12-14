import React, { useState, useRef, useEffect } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { motion, AnimatePresence } from 'framer-motion';
import { useLearner } from '../../context/LearnerContext';
import { Send, X, Compass, Sparkles, CornerDownLeft } from 'lucide-react';
import { dateLabel } from '../../context/workspaceSelectors';
import { webUrl } from '../../utils/api';
import { slideOverRight, backdrop } from '../../utils/motion';

const suggestions = [
  'What should I study next?',
  'Help me understand my prerequisites.',
  'How can I practice this with a project?',
];

export function AssistantDrawer() {
  const { assistant, closeAssistant: onClose, goal, path, activePhase, nodeById, authenticatedApi } = useLearner();
  const { open: isOpen, nodeId, draft } = assistant;
  const [input, setInput] = useState(draft);
  const [assistantMessages, setMessages] = useState([]);
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const [replySeconds, setReplySeconds] = useState(null);
  const [firstTextSeconds, setFirstTextSeconds] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [sendError, setSendError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const pendingReply = useRef(null);
  useEffect(() => () => pendingReply.current?.abort(), [isOpen, goal?.id]);
  const revision = useRef(0);
  const messagesEndRef = useRef(null);
  const dialogRef = useRef(null);

  useEffect(() => {
    if (isOpen) {
      setInput(draft);
      setSendError('');
    }
  }, [assistant, draft, isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const controller = new AbortController();
    const { signal } = controller;
    const startRevision = revision.current;
    setLoading(true);
    setLoadError('');
    authenticatedApi('/chat', { signal }).then(({ messages }) => {
      if (!signal.aborted && revision.current === startRevision && !pendingReply.current) {
        setMessages(messages);
        setFirstTextSeconds(null);
        setReplySeconds(null);
      }
    }).catch((error) => {
      if (!signal.aborted && revision.current === startRevision) setLoadError(error.message);
    }).finally(() => {
      if (!signal.aborted) setLoading(false);
    });
    return () => controller.abort();
  }, [isOpen, attempt, authenticatedApi]);

  useEffect(() => {
    if (isOpen) messagesEndRef.current?.scrollIntoView({ block: 'nearest' });
  }, [assistantMessages, isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const previous = document.body.style.overflow;
    const previousFocus = document.activeElement;
    document.body.style.overflow = 'hidden';
    const onKey = (event) => {
      if(event.key==='Tab') {
        const items=[...(dialogRef.current?.querySelectorAll('button:enabled, a[href], input:enabled') || [])].filter(item=>item.getClientRects().length);
        const first=items[0],last=items.at(-1);
        if(event.shiftKey && document.activeElement===first){event.preventDefault();last?.focus();}
        if(!event.shiftKey && document.activeElement===last){event.preventDefault();first?.focus();}
      }
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = previous;
      if(previousFocus?.isConnected)previousFocus.focus();
      document.removeEventListener('keydown', onKey);
    };
  }, [isOpen, onClose]);

  async function handleSubmit(event, retry) {
    event.preventDefault();
    const message = retry ? retry.content : input.trim();
    if (!message || sending || loading) return;
    const controller = new AbortController();
    pendingReply.current = controller;
    const optimistic = { id: crypto.randomUUID(), sender: 'user', content: message, timestamp: new Date().toISOString() };
    setMessages(previous => [...(retry ? previous.filter(turn => turn.id !== retry.id && turn.replyTo !== retry.id) : previous), optimistic]);
    if (!retry) setInput('');
    setSending(true);
    const started = performance.now();
    setReplySeconds(null);
    setFirstTextSeconds(null);
    setSendError('');
    revision.current += 1;
    try {
      const partialId=crypto.randomUUID();
      let firstText=false;
      const { messages } = await authenticatedApi('/chat/stream', {
        method: 'POST', signal: controller.signal,
        body: { message, ...(nodeId ? { nodeId } : {}) },
        onFrame: frame => {
          if(frame.type!=='text' || !frame.content)return;
          if(!firstText){firstText=true;setFirstTextSeconds(((performance.now()-started)/1000).toFixed(1));}
          setMessages(previous=>{
            const partial={id:partialId,replyTo:optimistic.id,sender:'assistant',content:frame.content,streaming:true,timestamp:new Date().toISOString()};
            return previous.some(turn=>turn.id===partialId)?previous.map(turn=>turn.id===partialId?partial:turn):[...previous,partial];
          });
        },
      });
      revision.current += 1;
      setMessages(messages);
      setReplySeconds(((performance.now() - started) / 1000).toFixed(1));

      setLoadError('');
    } catch (error) {
      setMessages(previous => previous.map(turn => turn.id === optimistic.id ? { ...turn, failed: true } : turn.streaming ? {...turn,streaming:false,interrupted:true} : turn));

      if (!controller.signal.aborted) setSendError(error.message);
    } finally {
      pendingReply.current = null;
      setSending(false);
    }
  }

  return (
    <AnimatePresence>
      {isOpen && (
        <>
          <motion.div
            variants={backdrop}
            initial="hidden"
            animate="show"
            exit="exit"
            onClick={onClose}
            className="fixed inset-0 z-[60] bg-stone-950/40 backdrop-blur-sm"
          />
          <motion.aside
            ref={dialogRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="coach-title"
            variants={slideOverRight}
            initial="hidden"
            animate="show"
            exit="exit"
            className="fixed inset-y-0 right-0 z-[61] w-full max-w-md bg-white dark:bg-[#0e0e10] border-l border-stone-200 dark:border-white/[0.08] flex flex-col text-stone-900 dark:text-stone-100"
          >
            {/* Header */}
            <div className="px-4 py-3.5 border-b border-stone-200 dark:border-white/[0.08] flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-lg bg-amber-500 flex items-center justify-center">
                  <Compass className="w-5 h-5 text-stone-950" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h3 id="coach-title" className="font-display font-semibold text-stone-900 dark:text-white text-sm">HADES Coach</h3>
                    <span className="mono-label text-[8px] text-amber-600 dark:text-amber-400 border border-amber-500/30 rounded px-1 py-0.5">
                      Context-aware
                    </span>
                  </div>
                  <p className="text-[11px] text-stone-500 dark:text-stone-400 mt-0.5">Coaching your saved roadmap · {goal?.targetRole || path.title}</p>
                </div>
              </div>
              <button
                onClick={onClose}
                className="p-1.5 rounded-lg text-stone-400 hover:text-stone-900 dark:hover:text-white hover:bg-stone-100 dark:hover:bg-white/[0.06] transition"
                aria-label="Close coach"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Context bar */}
            <div className="px-4 py-2.5 bg-stone-50 dark:bg-white/[0.02] border-b border-stone-200 dark:border-white/[0.08] flex items-center justify-between">
              <span className="text-[11px] text-stone-600 dark:text-stone-300 flex items-center gap-1.5 min-w-0">
                <span className="w-1.5 h-1.5 rounded-full bg-amber-500 shrink-0" />
                <span className="truncate">
                  {nodeById[nodeId]?.title || activePhase?.title || path.title}
                </span>
              </span>
              <span className="mono-label text-[9px] text-stone-400 dark:text-stone-500 shrink-0 ml-2">
                {path.overallProgress}% covered
              </span>
            </div>

            {/* Messages */}
            <div className="flex-1 overflow-y-auto p-4 space-y-4">
              {loading && <p role="status" className="text-sm text-stone-500">Loading conversation…</p>}
              {loadError && <div className="space-y-2">
                <p role="alert" className="text-sm text-rose-600 dark:text-rose-400">{loadError}</p>
                <button type="button" onClick={() => setAttempt((value) => value + 1)} className="text-sm text-amber-700 dark:text-amber-400 hover:underline">Retry conversation</button>
              </div>}
              {!loading && !loadError && assistantMessages.length === 0 && (
                <p className="text-sm text-stone-500 dark:text-stone-400">Start a conversation about your roadmap.</p>
              )}
              {assistantMessages.map((msg) => (
                <div key={msg.id} className={`flex gap-2.5 ${msg.sender === 'user' ? 'justify-end' : 'justify-start'}`}>
                  {msg.sender === 'assistant' && (
                    <div className="w-7 h-7 rounded-lg bg-amber-500/15 border border-amber-500/30 flex items-center justify-center shrink-0 mt-0.5">
                      <Compass className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                    </div>
                  )}
                  <div
                    className={`max-w-[82%] rounded-xl px-3.5 py-2.5 text-[13px] leading-relaxed whitespace-pre-wrap ${
                      msg.sender === 'user'
                        ? 'bg-amber-500 text-stone-950 rounded-br-sm'
                        : 'bg-stone-100 dark:bg-white/[0.05] text-stone-800 dark:text-stone-200 border border-stone-200 dark:border-white/[0.06] rounded-bl-sm'
                    }`}
                  >
                    <div className="break-words">{msg.sender === 'user' ? msg.content : <ReactMarkdown remarkPlugins={[remarkGfm]} components={{
                      h1: ({children}) => <h4 className="font-semibold text-base mb-3 whitespace-normal">{children}</h4>,
                      h2: ({children}) => <h4 className="font-semibold mt-3 mb-2 whitespace-normal">{children}</h4>,
                      h3: ({children}) => <h4 className="font-semibold mt-3 mb-2 whitespace-normal">{children}</h4>,
                      table: ({children}) => <div className="overflow-x-auto my-3"><table className="text-xs border-collapse whitespace-normal">{children}</table></div>,
                      th: ({children}) => <th className="border border-stone-500/30 p-2 text-left">{children}</th>,
                      td: ({children}) => <td className="border border-stone-500/30 p-2">{children}</td>,
                      p: ({children}) => <p className="mb-3 last:mb-0 whitespace-normal">{children}</p>,
                      pre: ({children}) => <pre className="my-3 p-3 rounded-lg bg-black/10 dark:bg-black/40 overflow-x-auto whitespace-pre text-xs">{children}</pre>,
                      ul: ({children}) => <ul className="list-disc pl-5 mb-3 whitespace-normal">{children}</ul>,
                      ol: ({children}) => <ol className="list-decimal pl-5 mb-3 whitespace-normal">{children}</ol>,
                      a: ({children}) => <span>{children}</span>,
                    }}>{msg.content.replace(/\(?\b(?:resource\s*)?ID\s*:\s*[^\s)]+\)?/gi,'').replace(/\b(?:custom-[a-f0-9]{16,}|[a-f0-9]{32,})\b/gi,'')}</ReactMarkdown>}</div>
                    {msg.interrupted && <p className="text-xs text-rose-500 mt-2">Incomplete reply · Not saved</p>}
                    {msg === assistantMessages.at(-1) && msg.sender === 'assistant' && firstTextSeconds && <p className="text-xs text-stone-500 mt-2">First text in {firstTextSeconds}s{replySeconds ? ` · Complete in ${replySeconds}s` : msg.interrupted ? ' · Interrupted' : ' · Generating…'}</p>}
                    {msg.resources?.map((resource) => {
                      const url = webUrl(resource.url);
                      return url && <a key={resource.id} href={url} target="_blank" rel="noreferrer" className="block break-words underline mt-1">{resource.title}</a>;
                    })}
                    <div className={`mono-label text-[8px] mt-1.5 ${msg.sender === 'user' ? 'text-stone-800/60' : 'text-stone-400 dark:text-stone-500'}`}>
                      {msg.failed ? <button type="button" disabled={sending || loading} className="underline" onClick={event => handleSubmit(event, msg)}>Retry</button> : dateLabel(msg.timestamp)}
                    </div>
                  </div>
                </div>
              ))}
              <div ref={messagesEndRef} />
            </div>

            {/* Suggested prompts */}
            <div className="p-3 border-t border-stone-200 dark:border-white/[0.08]">
              <div className="mono-label text-stone-400 dark:text-stone-500 mb-2 flex items-center gap-1.5">
                <Sparkles className="w-3 h-3 text-amber-500" /> Try asking
              </div>
              <div className="flex flex-wrap gap-1.5">
                {suggestions.map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    onClick={() => setInput(prompt)}
                    className="text-left text-xs bg-stone-50 dark:bg-white/[0.03] hover:bg-amber-500/10 text-stone-600 dark:text-stone-300 hover:text-amber-700 dark:hover:text-amber-300 border border-stone-200 dark:border-white/10 hover:border-amber-500/40 px-2.5 py-1.5 rounded-lg transition line-clamp-1"
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            </div>

            {/* Composer */}
            <form onSubmit={handleSubmit} className="p-3 border-t border-stone-200 dark:border-white/[0.08]">
              <div className="relative flex items-center">
                <input
                  aria-label="Message to HADES Coach"
                  autoFocus
                  maxLength={2500}
                  type="text"
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  placeholder="Ask about your path, prerequisites, what to build…"
                  className="w-full bg-stone-50 dark:bg-white/[0.03] border border-stone-200 dark:border-white/10 rounded-lg pl-3.5 pr-11 py-2.5 text-[13px] text-stone-900 dark:text-white placeholder-stone-400 dark:placeholder-stone-500 focus:outline-none focus:border-amber-500 focus:ring-1 focus:ring-amber-500/40 transition"
                />
                <button
                  type="submit"
                  disabled={!input.trim() || sending || loading}
                  className="absolute right-1.5 p-1.5 rounded-md bg-amber-500 hover:bg-amber-400 disabled:opacity-40 disabled:hover:bg-amber-500 text-stone-950 transition"
                  aria-label="Send"
                >
                  <Send className="w-4 h-4" />
                </button>
              </div>
              {sending && <p role="status" className="mt-2 text-xs text-stone-500">{firstTextSeconds ? 'Writing your reply…' : 'Preparing your reply…'} <button type="button" onClick={() => pendingReply.current?.abort()}>Cancel</button></p>}
              {sendError && <p role="alert" className="mt-2 text-sm text-rose-600 dark:text-rose-400">{sendError} {assistantMessages.some(turn=>turn.failed) && <button type="button" className="font-semibold underline" disabled={sending || loading} onClick={event=>handleSubmit(event,assistantMessages.findLast(turn=>turn.failed))}>Retry</button>}</p>}
              <p className="mono-label text-[9px] text-stone-400 dark:text-stone-500 mt-2 flex items-center gap-1 justify-end">
                <CornerDownLeft className="w-3 h-3" /> to send
              </p>
            </form>
          </motion.aside>
        </>
      )}
    </AnimatePresence>
  );
}



