import React, { useState } from 'react';
import {
  Award,
  Briefcase,
  Code2,
  GraduationCap,
  Mail,
  MapPin,
  Sparkles,
  Target,
  X,
} from 'lucide-react';
import { FOUNDER_PROFILE } from '../data/founderProfile';

interface DeveloperModalProps {
  open: boolean;
  onClose: () => void;
  onAskAboutDeveloper: () => void;
}

export const DeveloperModal: React.FC<DeveloperModalProps> = ({
  open,
  onClose,
  onAskAboutDeveloper,
}) => {
  const [selectedPhotoIdx, setSelectedPhotoIdx] = useState(0);

  if (!open) return null;

  const activePhoto = FOUNDER_PROFILE.photos[selectedPhotoIdx] ?? FOUNDER_PROFILE.photos[0];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="developer-modal-title"
    >
      <div className="w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#11141E] shadow-2xl">
        {/* Pinned Header with Portrait & Core Info */}
        <div className="shrink-0 flex items-start justify-between gap-4 px-5 pt-5 pb-4 sm:px-6 sm:pt-6 border-b border-slate-100 dark:border-white/[0.07]">
          <div className="flex flex-col sm:flex-row sm:items-center gap-4">
            <img
              src={activePhoto.url}
              alt={activePhoto.title}
              className="w-20 h-20 sm:w-22 sm:h-22 rounded-2xl object-cover border border-slate-200 dark:border-white/15 shadow-md shrink-0 bg-slate-100 dark:bg-slate-900"
            />
            <div>
              <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-sky-600 dark:text-sky-400">
                <Sparkles className="w-3.5 h-3.5" />
                <span>Founder &amp; Developer of MUBZ AI</span>
              </div>
              <h2
                id="developer-modal-title"
                className="mt-1 font-display text-xl sm:text-2xl font-semibold text-slate-900 dark:text-white"
              >
                {FOUNDER_PROFILE.name}
              </h2>
              <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600 dark:text-slate-300">
                <span className="inline-flex items-center gap-1">
                  <MapPin className="w-3.5 h-3.5 text-sky-500" />
                  <span>{FOUNDER_PROFILE.location}</span>
                </span>
                <a
                  href={`mailto:${FOUNDER_PROFILE.email}`}
                  className="inline-flex items-center gap-1 text-sky-600 dark:text-sky-400 hover:underline"
                >
                  <Mail className="w-3.5 h-3.5" />
                  <span>{FOUNDER_PROFILE.email}</span>
                </a>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close founder and developer profile dialog"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-900 dark:hover:text-white shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Content Body */}
        <div className="flex-1 overflow-y-auto px-5 py-4 sm:px-6 space-y-4">
          {/* Interactive Photo Strip */}
          <div>
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2">
              Founder Gallery
            </div>
            <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
              {FOUNDER_PROFILE.photos.map((photo, idx) => {
                const isSelected = idx === selectedPhotoIdx;
                return (
                  <button
                    key={photo.url}
                    type="button"
                    onClick={() => setSelectedPhotoIdx(idx)}
                    aria-label={`View ${photo.title}`}
                    className={`relative w-12 h-12 rounded-xl overflow-hidden shrink-0 border-2 transition-all ${
                      isSelected
                        ? 'border-sky-500 scale-105 shadow-sm'
                        : 'border-slate-200 dark:border-white/10 opacity-75 hover:opacity-100'
                    }`}
                  >
                    <img
                      src={photo.url}
                      alt={photo.title}
                      className="w-full h-full object-cover"
                    />
                  </button>
                );
              })}
            </div>
          </div>

          {/* Bio & Sections */}
          <div className="space-y-3.5 text-xs sm:text-[13px] text-slate-700 dark:text-slate-300">
            <section className="rounded-xl border border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-white/[0.03] p-4">
              <h3 className="font-display text-xs font-semibold uppercase tracking-wider text-slate-900 dark:text-white mb-1.5">
                Professional Summary
              </h3>
              <p className="leading-relaxed">{FOUNDER_PROFILE.summary}</p>
            </section>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <section className="rounded-xl border border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-white/[0.03] p-4">
                <div className="flex items-center gap-1.5 font-display text-xs font-semibold uppercase tracking-wider text-slate-900 dark:text-white mb-2">
                  <GraduationCap className="w-4 h-4 text-sky-500" />
                  <span>Education</span>
                </div>
                <div className="font-semibold text-slate-900 dark:text-white">
                  {FOUNDER_PROFILE.education.degree}
                </div>
                <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  {FOUNDER_PROFILE.education.status}
                </div>
              </section>

              <section className="rounded-xl border border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-white/[0.03] p-4">
                <div className="flex items-center gap-1.5 font-display text-xs font-semibold uppercase tracking-wider text-slate-900 dark:text-white mb-2">
                  <Target className="w-4 h-4 text-emerald-500" />
                  <span>Vision &amp; Goal</span>
                </div>
                <p className="leading-relaxed text-xs">{FOUNDER_PROFILE.goal}</p>
              </section>
            </div>

            <section className="rounded-xl border border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-white/[0.03] p-4">
              <div className="flex items-center gap-1.5 font-display text-xs font-semibold uppercase tracking-wider text-slate-900 dark:text-white mb-2">
                <Briefcase className="w-4 h-4 text-amber-500" />
                <span>Experience — {FOUNDER_PROFILE.role}</span>
              </div>
              <ul className="list-disc pl-4 space-y-1 text-xs">
                {FOUNDER_PROFILE.experience.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </section>

            <section className="rounded-xl border border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-white/[0.03] p-4">
              <div className="flex items-center gap-1.5 font-display text-xs font-semibold uppercase tracking-wider text-slate-900 dark:text-white mb-2.5">
                <Award className="w-4 h-4 text-violet-500" />
                <span>Skills &amp; Leadership</span>
              </div>
              <div className="space-y-2">
                <div className="flex flex-wrap gap-1.5">
                  {FOUNDER_PROFILE.technicalSkills.map((skill) => (
                    <span
                      key={skill}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-medium bg-sky-500/10 border border-sky-500/25 text-sky-700 dark:text-sky-300"
                    >
                      <Code2 className="w-3 h-3" />
                      <span>{skill}</span>
                    </span>
                  ))}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {FOUNDER_PROFILE.professionalSkills.map((skill) => (
                    <span
                      key={skill}
                      className="px-2.5 py-1 rounded-lg text-[11px] font-medium bg-white dark:bg-white/[0.06] border border-slate-200 dark:border-white/10 text-slate-700 dark:text-slate-200"
                    >
                      {skill}
                    </span>
                  ))}
                </div>
              </div>
            </section>
          </div>
        </div>

        {/* Pinned Action Footer */}
        <div className="shrink-0 px-5 py-3.5 sm:px-6 border-t border-slate-100 dark:border-white/[0.07] bg-white dark:bg-[#11141E] flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-2 rounded-xl text-xs font-medium border border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/[0.06]"
          >
            Close
          </button>
          <button
            type="button"
            onClick={() => {
              onClose();
              onAskAboutDeveloper();
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold bg-[#3B6EF5] hover:bg-[#2E5CE0] text-white"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>Ask MUBZ AI</span>
          </button>
        </div>
      </div>
    </div>
  );
};
