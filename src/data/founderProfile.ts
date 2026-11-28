import type { DiscoveredImage, KnowledgeCard } from '../types';

export const FOUNDER_PROFILE = {
  name: 'Syed Mohammad Kaif',
  role: 'Founder & Creator | MUBZ AI',
  location: 'Andhra Pradesh',
  email: 'syedmoahmmedkaif78@gmail.com',
  summary:
    'Ambitious B.Tech student specializing in Artificial Intelligence and Data Science with a strong entrepreneurial drive and proven full-stack development experience as the creator and founder of MUBZ AI. Possesses advanced analytical thinking and leadership skills, with a strategic goal to excel as a CEO and founder of a private technology organization.',
  education: {
    degree: 'Bachelor of Technology in Artificial Intelligence and Data Science',
    status: 'Currently in 3rd Year',
  },
  experience: [
    'Conceptualized, designed, and developed the MUBZ AI web application.',
    'Managed the full project lifecycle, from initial ideation to deployment.',
    'Leveraged technical proficiency to build functional, user-centric AI solutions.',
  ],
  technicalSkills: [
    'Artificial Intelligence',
    'Data Science',
    'Web Application Development',
    'Full-stack Programming',
  ],
  professionalSkills: [
    'Entrepreneurial Leadership',
    'Analytical Thinking',
    'Strategic Planning',
    'Project Management',
  ],
  goal:
    'To leverage technical expertise and leadership acumen to scale innovative ventures and serve as the CEO of a private, high-growth technology company.',
  primaryAvatar: '/assets/aistudio/WhatsApp_Image_2026-11-25_at_12.20.09_PM_706831da.jpeg',
  portraitPhoto: '/assets/aistudio/WhatsApp_Image_2026-11-25_at_12.24.09_PM_4cffa598.jpeg',
  photos: [
    {
      title: 'Syed Mohammad Kaif — Founder Portrait',
      url: '/assets/aistudio/WhatsApp_Image_2026-11-25_at_12.20.09_PM_706831da.jpeg',
      caption: 'Founder & Developer of MUBZ AI',
    },
    {
      title: 'Syed Mohammad Kaif — Campus & Outdoor',
      url: '/assets/aistudio/WhatsApp_Image_2026-11-25_at_12.24.09_PM_4cffa598.jpeg',
      caption: 'B.Tech AI & Data Science (3rd Year)',
    },
    {
      title: 'Syed Mohammad Kaif — Studio Light',
      url: '/assets/aistudio/WhatsApp_Image_2026-11-25_at_12.18.08_PM_b145bcff.jpeg',
      caption: 'Syed Mohammad Kaif',
    },
    {
      title: 'Syed Mohammad Kaif — Mirror Portrait',
      url: '/assets/aistudio/WhatsApp_Image_2026-11-25_at_12.18.10_PM_7ab2efa2.jpeg',
      caption: 'Syed Mohammad Kaif',
    },
    {
      title: 'Syed Mohammad Kaif — Casual Blue',
      url: '/assets/aistudio/WhatsApp_Image_2026-11-25_at_12.18.09_PM__2__7a0e9eb9.jpeg',
      caption: 'Syed Mohammad Kaif',
    },
    {
      title: 'Syed Mohammad Kaif — Night Shot',
      url: '/assets/aistudio/WhatsApp_Image_2026-11-25_at_12.18.09_PM__1__9c5f71ff.jpeg',
      caption: 'Syed Mohammad Kaif',
    },
    {
      title: 'Syed Mohammad Kaif — Formal Jacket',
      url: '/assets/aistudio/WhatsApp_Image_2026-11-25_at_12.18.09_PM_5e0357cb.jpeg',
      caption: 'Syed Mohammad Kaif',
    },
    {
      title: 'Syed Mohammad Kaif — Workspace Portrait',
      url: '/assets/aistudio/WhatsApp_Image_2026-11-25_at_12.18.10_PM__1__57b03565.jpeg',
      caption: 'Syed Mohammad Kaif',
    },
  ],
};

export const FOUNDER_KNOWLEDGE_CARD: KnowledgeCard = {
  title: FOUNDER_PROFILE.name,
  subtitle: FOUNDER_PROFILE.role,
  summary: FOUNDER_PROFILE.summary,
  facts: [
    { label: 'Location', value: FOUNDER_PROFILE.location },
    { label: 'Education', value: 'B.Tech in AI & Data Science (3rd Year)' },
    { label: 'Contact', value: FOUNDER_PROFILE.email },
    { label: 'Goal', value: 'CEO & Founder of a private tech company' },
  ],
};

export const FOUNDER_DISCOVERED_IMAGES: DiscoveredImage[] = FOUNDER_PROFILE.photos.slice(0, 6).map((p) => ({
  title: p.title,
  imageUrl: p.url,
  thumbnailUrl: p.url,
  sourceUrl: p.url,
  sourceName: 'MUBZ AI Founder Profile',
  description: p.caption,
}));
