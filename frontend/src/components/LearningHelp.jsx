import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronDown, Code2, Briefcase, Mail, Phone, MessageSquare, Share2 } from 'lucide-react';

const questions = [
  ['Can I create a roadmap for a custom role?', 'Enter your role or skill, then tell HADES about your experience, interests and study time. Review your choices and generate your roadmap. Custom plans can take a few minutes.'],
  ['How do I choose what to study next?', 'Open Learning Path and find the first unfinished topic in your current stage. Check its prerequisites before moving on. You can also open the suggested topic on your dashboard.'],
  ['Where are the videos and exercises?', 'Open a topic and choose Videos & playlists, Reading or Practice. Resources vary by topic. If a section is empty, ask Coach for an explanation or a practice question.'],
  ['How do I save my progress?', 'Open a topic and choose Learning or Done under Your status. Use Save progress on individual resources to track how much you’ve covered.'],
  ['Can I switch between courses?', 'If you have multiple roadmaps, open Learning Path and use Your courses to switch. Each roadmap keeps its own progress.'],
  ['What can I ask Coach?', 'Ask in English about a topic, your next step or how to use HADES. For a focused explanation, open a topic and select Ask Coach about this topic.'],
];

const email = import.meta.env.VITE_SUPPORT_EMAIL?.trim();
const phone = import.meta.env.VITE_SUPPORT_PHONE?.trim();
const contacts = [
  ['Call support', Phone, /^\+?\d{7,15}$/.test(phone || '') && 'tel:' + phone],
  ['Email support', Mail, /^[^\s@?]+@[^\s@?]+\.[^\s@?]+$/.test(email || '') && 'mailto:' + email],
  ['LinkedIn', Briefcase, import.meta.env.VITE_LINKEDIN_URL],
  ['GitHub', Code2, import.meta.env.VITE_GITHUB_URL],
].filter(([, , url]) => url && /^(tel:|mailto:|https:\/\/)/i.test(url));
const action = 'inline-flex items-center justify-center gap-2 rounded-lg border border-stone-400/40 px-3 py-2.5 text-sm font-semibold hover:border-amber-500';

export function LearningHelp({ onCoach }) {
  const [notice, setNotice] = useState('');
  async function share() {
    const url = window.location.origin + '/';
    setNotice('');
    try {
      if (navigator.share) await navigator.share({ title: 'HADES', url });
      else {
        await navigator.clipboard.writeText(url);
        setNotice('Homepage link copied.');
      }
    } catch (error) {
      if (error.name !== 'AbortError') setNotice('Copy this link to share HADES — ' + url);
    }
  }

  return (
    <section id="faq" aria-labelledby="faq-title" className="scroll-mt-24 rounded-2xl border border-stone-300/60 bg-stone-50 p-5 sm:p-7 dark:border-white/10 dark:bg-[#141416]">
      <div className="grid gap-4 lg:grid-cols-[1fr_2fr] lg:gap-10">
        <div>
          <p className="mono-label text-amber-800 dark:text-amber-400">Help center</p>
          <h2 id="faq-title" className="mt-2 font-display text-2xl font-bold">Frequently asked questions</h2>
        </div>
        <div className="divide-y divide-stone-300/70 dark:divide-white/10">
          {questions.map(([question, answer]) => (
            <details key={question} className="group">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-4 py-3 font-medium [&::-webkit-details-marker]:hidden">
                {question}<ChevronDown aria-hidden="true" className="h-4 w-4 shrink-0 group-open:rotate-180" />
              </summary>
              <p className="pb-4 text-sm leading-relaxed text-stone-600 dark:text-stone-300">{answer}</p>
            </details>
          ))}
        </div>
      </div>
      <div className="mt-5 flex flex-wrap items-center justify-between gap-4 border-t border-stone-300/70 pt-5 dark:border-white/10">
        <h3 className="font-display text-xl font-semibold">Connect with HADES</h3>
        <div className="flex flex-wrap gap-2">
          {onCoach ? <button className={action} onClick={() => onCoach()}><MessageSquare size={16}/>Ask Coach</button>
            : <Link className={action} to="/dashboard"><MessageSquare size={16}/>Open dashboard</Link>}
          {contacts.map(([label, Icon, href]) => <a key={label} className={action} href={href} target={href.startsWith("https://") ? "_blank" : undefined} rel="noopener noreferrer"><Icon size={16}/>{label}</a>)}
          <button className={action} onClick={share}><Share2 size={16}/>Share HADES</button>
        </div>
      </div>
      <p role="status" className="break-words text-sm empty:hidden mt-2">{notice}</p>
    </section>
  );
}


