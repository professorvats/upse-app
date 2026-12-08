// Thin outline icons (16px, 1.5px stroke), drawn in currentColor.

const paths = {
  dashboard: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
  calculator: 'M6 3h12a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1zm2 3h8v4H8zm0 7h1m3 0h1m3 0v4m-8 0h1m3 0h1',
  monitor: 'M3 4h18v12H3zM12 16v4m-5 0h10',
  home: 'm3 11 9-8 9 8m-2-1v10h-5v-6h-4v6H5V10',
  maths: 'M4 6h7m-3.5-3.5v7M15 6h6M5 15l6 6m0-6-6 6m10-6h6m-6 5h6',
  palette: 'M12 3a9 9 0 1 0 0 18c2 0 3-1 2-3s0-3 2-3h2c5 0 3-12-6-12zM7 10h.01M10 7h.01M15 7h.01M18 10h.01',
  filter: 'M3 7h6m4 0h8M3 17h12m4 0h2M9 4v6m6 4v6',
  search: 'M16 10a6 6 0 1 1-12 0 6 6 0 0 1 12 0zm-2 4 6 6',
  chevronDown: 'm6 9 6 6 6-6',
  chevronUp: 'm6 15 6-6 6 6',
  book: 'M4 19V6a2 2 0 0 1 2-2h12v13H6a2 2 0 0 0-2 2zm0 0a2 2 0 0 0 2 2h12',
  courthouse: 'm3 9 9-5 9 5H3zm2 10h14M3 21h18M7 11v6m5-6v6m5-6v6',
  globe: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zm0 0a4 9 0 1 0 0-18 4 9 0 0 0 0 18zM3 12h18',
  scroll: 'M7 17h11a2 2 0 0 1 0 4H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v2h-4v9M6 4a2 2 0 0 1 2 2v2m2 3h3m-3 3h3',
  chart: 'M4 4v16h17M8 16v-3m5 3V9m5 7V6',
  leaf: 'M5 19c0-7 4-12 14-14 0 9-4 13-10 13H6m0 1 8-8',
  flask: 'M9 3h6m-5 0v7l-5 8a2 2 0 0 0 2 3h10a2 2 0 0 0 2-3l-5-8V3M8 15h8',
  plus: 'M12 5v14M5 12h14',
  arrowRight: 'M5 12h14M13 6l6 6-6 6',
  arrowLeft: 'M19 12H5M11 6l-6 6 6 6',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  x: 'M6 6l12 12M18 6L6 18',
  clock: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3 2',
  users: 'M9 11.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM2.5 20c.8-3.5 3.4-5 6.5-5s5.7 1.5 6.5 5M16 4.5a3.5 3.5 0 0 1 0 7M18 15c2 .6 3.2 2.2 3.5 5',
  link: 'M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1',
  copy: 'M11 9h7a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2h-7a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2zM5 15V6a2 2 0 0 1 2-2h8',
  lock: 'M7 11h10a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-6a2 2 0 0 1 2-2zM8 11V8a4 4 0 0 1 8 0v3',
  bulb: 'M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.6.4 1 1.1 1 1.8V16h5v-.3c0-.7.4-1.4 1-1.8A6 6 0 0 0 12 3z',
  target: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8z',
  replay: 'M3 12a9 9 0 0 1 15.5-6.2L21 8M21 3v5h-5M21 12a9 9 0 0 1-15.5 6.2L3 16M3 21v-5h5',
} as const;

export type IconName = keyof typeof paths;

export function Icon({ name, size = 16, strokeWidth = 1.5 }: { name: IconName; size?: number; strokeWidth?: number }) {
  return (
    <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round">
      <path d={paths[name]} />
    </svg>
  );
}

const subjectIcons: Readonly<Record<string, IconName>> = {
  polity: 'courthouse', geography: 'globe', history: 'scroll', economy: 'chart',
  environment: 'leaf', science: 'flask', maths: 'maths', mathematics: 'maths',
  csat: 'maths', 'art-culture': 'palette', accountancy: 'calculator', economics: 'chart',
  'business-studies': 'chart', 'political-science': 'courthouse', civics: 'courthouse',
  'social-science': 'globe', 'social-studies': 'globe', sociology: 'users', psychology: 'users',
  biology: 'leaf', agriculture: 'leaf', chemistry: 'flask', physics: 'flask',
  'computer-science': 'monitor', 'informatics-practices': 'monitor', 'home-science': 'home',
  english: 'book', hindi: 'book', sanskrit: 'book',
};

const topicIcons: Readonly<Record<string, IconName>> = {
  parliament: 'courthouse', constitution: 'scroll', judiciary: 'courthouse',
  'globes-and-maps': 'globe', biodiversity: 'leaf', 'plant-life': 'leaf',
  chemistry: 'flask', 'sculpture-and-painting': 'palette', inflation: 'chart',
};

export function SubjectIcon({ subjectId, topicId }: { subjectId: string | null; topicId?: string | null }) {
  const subject = subjectId?.replace(/^school-/, '') ?? '';
  const icon = topicIcons[topicId ?? ''] ?? subjectIcons[subject] ?? 'book';
  return <Icon name={icon} size={20} />;
}
