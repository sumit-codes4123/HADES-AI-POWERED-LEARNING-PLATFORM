import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Button } from '../ui';
import { ArrowRight, GitBranch, Play, Search, Wand2, CornerDownLeft } from 'lucide-react';
import { IMAGERY } from '../../utils/media';
import { fadeUp, staggerContainer } from '../../utils/motion';

export function Hero() {
  const navigate = useNavigate();
  const [searchQuery, setSearchQuery] = useState('');

  const suggestedRoles = [
    'Autonomous AI Agent Engineer',
    'Enterprise RAG & Search Architect',
    'Full Stack Developer',
    'Frontend Developer',
  ];

  const handleSearchAndGetRoadmap = (e, roleToUse = null) => {
    if (e) e.preventDefault();
    const query = (roleToUse || searchQuery).trim();
    if (!query) return;

    navigate(`/onboarding?${new URLSearchParams({ role: query })}`);
  };

  const stats = [
    { value: 'Your goal', label: 'Choose a role' },
    { value: 'Weekly plan', label: 'Follow a schedule' },
    { value: 'Practice', label: 'Build projects' },
    { value: 'Progress', label: 'Track your skills' },
  ];

  return (
    <section className="relative pt-24 pb-6 sm:pt-28 lg:pt-32 px-5 lg:px-8 overflow-hidden">


      <div className="mx-auto grid max-w-[1440px] items-center gap-8 lg:grid-cols-2 lg:gap-12">
      <motion.div
        variants={staggerContainer(0.08)}
        initial="hidden"
        animate="show"
        className="relative min-w-0 w-full max-w-2xl mx-auto text-center lg:text-left"
      >
          {/* Headline */}
        <motion.h1
          variants={fadeUp}
          className="font-display text-4xl sm:text-5xl xl:text-6xl font-bold tracking-tight text-stone-900 dark:text-white leading-[1.05]"
        >
          Choose a role.
          <br />
          Get a <span className="text-amber-700 dark:text-amber-400">weekly plan</span>.
        </motion.h1>

        <motion.p
          variants={fadeUp}
          className="mt-6 text-base sm:text-lg text-stone-600 dark:text-stone-400 max-w-2xl mx-auto leading-relaxed"
        >
          Tell HADES what you already know and where you want to go. Get a weekly roadmap with videos, reading and hands-on projects for each stage.
        </motion.p>

        {/* Search → roadmap */}
        <motion.div variants={fadeUp} className="mt-6">
          <form
            onSubmit={handleSearchAndGetRoadmap}
            className="relative flex flex-wrap items-center gap-2 p-2 rounded-xl bg-white dark:bg-[#141416] border border-stone-300 dark:border-white/10 shadow-elev focus-within:border-amber-500 dark:focus-within:border-amber-500 transition-colors"
          >
            <Search className="w-4.5 h-4.5 text-stone-400 dark:text-stone-500 ml-2.5 shrink-0" />
            <input
              type="text"
              aria-label="Target role"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Enter a role or skill"
              className="min-w-0 flex-1 bg-transparent px-1 py-2 text-sm sm:text-base text-stone-900 dark:text-white placeholder-stone-400 dark:placeholder-stone-500 focus:outline-none"
            />
            <Button type="submit" variant="primary" size="md" disabled={!searchQuery.trim()} icon={ArrowRight} className="w-full sm:w-auto shrink-0">
              Build path
            </Button>
          </form>

          {/* Suggested roles */}
          <div className="flex flex-wrap items-center justify-center lg:justify-start gap-2 mt-4">
            <span className="mono-label text-stone-400 dark:text-stone-500">Try</span>
            {suggestedRoles.map((role) => (
              <button
                key={role}
                type="button"
                onClick={() => {
                  setSearchQuery(role);
                  handleSearchAndGetRoadmap(null, role);
                }}
                className="group text-xs px-2.5 py-1 rounded-full bg-stone-100 dark:bg-white/[0.03] text-stone-600 dark:text-stone-300 hover:text-amber-700 dark:hover:text-amber-300 border border-stone-200 dark:border-white/10 hover:border-amber-500/40 transition flex items-center gap-1.5"
              >
                <GitBranch className="w-3 h-3 text-stone-400 group-hover:text-amber-500 transition-colors" />
                {role}
              </button>
            ))}
          </div>
        </motion.div>

        {/* Secondary CTAs */}
        <motion.div variants={fadeUp} className="flex flex-col sm:flex-row items-center justify-center lg:justify-start gap-3 mt-5">
          <Link to="/onboarding" className="w-full sm:w-auto">
            <Button size="md" variant="secondary" icon={Wand2} className="w-full">
              Set my learning goals
            </Button>
          </Link>
          <Link to="/dashboard" className="w-full sm:w-auto">
            <Button size="md" variant="ghost" icon={Play} className="w-full border border-stone-200 dark:border-white/10">
              Open dashboard
            </Button>
          </Link>
        </motion.div>
      </motion.div>

      {/* Framed real workspace image — a developer building, not AI clip-art */}
      <motion.div
        variants={fadeUp}
        initial="hidden"
        animate="show"
        transition={{ delay: 0.2 }}
        className="relative min-w-0 w-full max-w-2xl mx-auto"
      >
        <div className="relative rounded-2xl overflow-hidden border border-stone-200 dark:border-white/[0.08] bg-stone-100 dark:bg-[#101013] shadow-elev">
          {/* window chrome */}
          <div className="flex items-center gap-1.5 px-4 h-10 border-b border-stone-200 dark:border-white/[0.08] bg-white/80 dark:bg-white/[0.02]">
            <span className="w-2.5 h-2.5 rounded-full bg-stone-300 dark:bg-white/15" />
            <span className="w-2.5 h-2.5 rounded-full bg-stone-300 dark:bg-white/15" />
            <span className="w-2.5 h-2.5 rounded-full bg-stone-300 dark:bg-white/15" />
            <span className="mono-label text-stone-400 dark:text-stone-500 ml-3">hades — mission control</span>
          </div>
          <div className="relative aspect-[16/8] lg:aspect-[5/4] overflow-hidden">
            <img
              src={IMAGERY.heroWorkspace}
              alt="A developer building software at a multi-monitor workstation"
              className="absolute inset-0 w-full h-full object-cover"
              loading="lazy"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-stone-950/70 via-transparent to-transparent" />
            <div className="absolute bottom-4 left-4 right-4 flex items-end justify-between gap-4">
              <div>
                <span className="mono-label text-amber-400">Example project</span>
                <p className="text-white font-display font-semibold text-sm sm:text-base mt-1">
                  Build an AI research assistant · Stage 2 of 4
                </p>
              </div>
              <span className="hidden sm:inline-flex mono-label text-[10px] text-white/70 border border-white/20 rounded px-2 py-1 backdrop-blur">
                45% complete
              </span>
            </div>
          </div>
        </div>
      </motion.div>

      </div>
      {/* Stat rail */}
      <div className="relative max-w-[1440px] mx-auto mt-8 grid gap-y-4 grid-cols-2 md:grid-cols-4 divide-x divide-stone-200 dark:divide-white/[0.08] border-t border-stone-200 dark:border-white/[0.08] pt-6">
        {stats.map((s) => (
          <div key={s.label} className="px-2 text-center">
            <div className="font-display text-lg sm:text-xl font-semibold text-stone-900 dark:text-white">{s.value}</div>
            <div className="text-sm text-stone-600 dark:text-stone-300 mt-1">{s.label}</div>
          </div>
        ))}
      </div>
    </section>
  );
}
