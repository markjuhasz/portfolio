export type TimelineEntryType = "work" | "education";

export type TimelineEntry = {
  id: string;
  yearStart: number;
  yearEnd: number | null;
  years: string;
  role: string;
  org: string;
  location?: string;
  type: TimelineEntryType;
  highlights?: string[];
};

export const timeline: TimelineEntry[] = [
  {
    id: "work-1",
    yearStart: 2024,
    yearEnd: null,
    years: "2024–Now",
    role: "Product Designer",
    org: "Lab49",
    location: "Budapest",
    type: "work",
    highlights: [
      "Design bespoke digital product experiences for financial markets clients.",
      "Partner with engineering and stakeholders on innovative technology solutions.",
      "Shape end-to-end flows, interfaces, and design standards for client delivery.",
    ],
  },
  {
    id: "work-2",
    yearStart: 2023,
    yearEnd: 2024,
    years: "2023–2024",
    role: "Visual Designer",
    org: "Lab49",
    location: "Budapest",
    type: "work",
    highlights: [
      "Created visual design for financial services products and client-facing deliverables.",
      "Built presentation assets, UI treatments, and brand-aligned design language.",
      "Supported product teams with high-fidelity visuals and design documentation.",
    ],
  },
  {
    id: "work-3",
    yearStart: 2019,
    yearEnd: 2022,
    years: "2019–2022",
    role: "Creative Designer",
    org: "Vodafone",
    location: "Budapest",
    type: "work",
    highlights: [
      "Created digital assets—landing pages, emails, presentations, infographics, and HTML5 banners.",
      "Applied detailed brand guidelines across channels, including select print materials.",
      "Developed design systems use across Vodafone platforms and accessible, usable visual solutions.",
    ],
  },
  {
    id: "work-4",
    yearStart: 2013,
    yearEnd: 2019,
    years: "2013–2019",
    role: "Designer",
    org: "Freelance",
    location: "Glasgow, Barcelona, Budapest",
    type: "work",
    highlights: [
      "Created designs for different channels and audiences across the UK and Europe.",
      "Researched and interpreted data visually for clients and agencies.",
      "Worked with This is Milk, RiseHigh, and Sparrho; designed for Tide, Nike, and FC Barcelona.",
    ],
  },
  {
    id: "work-5",
    yearStart: 2015,
    yearEnd: 2015,
    years: "2015",
    role: "Graphic Design Intern",
    org: "Uber Digital",
    location: "London",
    type: "work",
    highlights: [
      "Supported website development for Total, GT Nexus, and KFC.",
      "Created visual assets, style guides, and simple animations for web projects.",
      "Worked within a small agency team on multi-brand digital deliverables.",
    ],
  },
  {
    id: "work-6",
    yearStart: 2014,
    yearEnd: 2014,
    years: "2014",
    role: "Graphic Designer",
    org: "IDAPT",
    location: "Barcelona",
    type: "work",
    highlights: [
      "Migrated the site to Shopify and updated content and visuals.",
      "Coordinated with a product development team in China on printing and packaging QC.",
      "Created a Kickstarter campaign that reached 550% of its goal with 2,700+ backers.",
    ],
  },
  {
    id: "edu-1",
    yearStart: 2015,
    yearEnd: 2019,
    years: "2015–2019",
    role: "BA (Hons) International Business and HRM",
    org: "Glasgow Caledonian University",
    location: "United Kingdom",
    type: "education",
    highlights: [
      "Second Upper honours; expanded knowledge of culture, diversity, and motivation.",
      "Conducted primary and secondary research, including ethnographic studies.",
      "Worked with local charities to update websites and help present their work.",
    ],
  },
  {
    id: "edu-2",
    yearStart: 2012,
    yearEnd: 2014,
    years: "2012–2014",
    role: "Design Management and Entrepreneurship",
    org: "IBA Erhvervsakademi Kolding",
    location: "Kolding, Denmark",
    type: "education",
    highlights: [
      "Studied Design Thinking and the Danish innovation model for problem solving.",
      "Developed services and products through structured development steps.",
      "Collaborated with LEGO on a project and helped a local bank reach young customers.",
    ],
  },
];
