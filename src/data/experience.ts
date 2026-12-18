export interface Role {
  company: string;
  title: string;
  period: string;
  note?: string;
  summary: string;
  stack: string[];
}

export interface Education {
  school: string;
  credential: string;
  period: string;
  location?: string;
}

export const EXPERIENCE: Role[] = [
  {
    company: 'DataAnnotation',
    title: 'Software Engineering SME (AI Evals)',
    period: 'Dec 2024 – Present',
    note: 'Full-time since Nov 2025',
    summary:
      'Coding-agent evals and reference solutions across REST APIs, concurrency, SQL, and Docker harnesses.',
    stack: ['Python', 'TypeScript', 'SQL', 'Docker'],
  },
  {
    company: 'Vast Bank',
    title: 'Production Support & App Engineer',
    period: 'May 2023 – Apr 2024',
    summary:
      'Org-wide incident calls, overnight AWS deploys, and a Node.js CLI parsing millions of ISO 8583 logs.',
    stack: ['Node.js', 'SQL', 'AWS', 'ISO 8583'],
  },
  {
    company: 'enChoice, Inc.',
    title: 'Software Engineer',
    period: 'Jul 2020 – May 2023',
    summary:
      'Java ETL pipelines for tens of millions of records, a 5M+ email extractor, and a 10x+ MSSQL speedup.',
    stack: ['Java', 'ETL', 'MSSQL'],
  },
  {
    company: 'FedEx (Atos Syntel)',
    title: 'ServiceNow Developer',
    period: 'Jun 2019 – Jun 2020',
    summary:
      'Rewrote Asset Management REST APIs in JavaScript and replaced legacy Perl file parsers.',
    stack: ['JavaScript', 'ServiceNow', 'SQL'],
  },
  {
    company: 'FedEx (Atos Syntel)',
    title: 'Java & Angular Developer',
    period: 'Nov 2018 – May 2019',
    summary:
      "Led an onshore/offshore team on FedEx's core Java/Spring and Angular pricing module.",
    stack: ['Java', 'Spring', 'Angular'],
  },
];

export const EDUCATION: Education[] = [
  {
    school: 'Gauntlet AI',
    credential: 'Cohort 6',
    period: '2026',
  },
  {
    school: "St. Edward's University",
    credential: 'B.S. Computer Science',
    period: '2018',
    location: 'Austin, TX',
  },
];

export const CORE_STACK: { label: string; items: string }[] = [
  {
    label: 'Languages',
    items: 'Python, TypeScript, Java, SQL, C++23, Swift',
  },
  {
    label: 'Backend & Cloud',
    items: 'Node.js, React, Spring, AWS, Cloudflare Workers, Docker',
  },
  {
    label: 'AI & Graphics',
    items: 'Eval harnesses, SFT/DPO LoRA, RAG, Metal 3/4 ray tracing',
  },
];
