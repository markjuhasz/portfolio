'use client';

import {
  HomeProjectsView,
  type HomeProjectItem,
} from '@web/components/home-projects-view';

const DEMO_PROJECTS: HomeProjectItem[] = [
  {
    id: 'p1',
    name: 'Checkout redesign',
    slug: 'checkout-redesign',
    status: 'active',
    productArea: 'Commerce',
    organizationSlug: 'studio',
  },
  {
    id: 'p2',
    name: 'Onboarding diary study',
    slug: 'onboarding-diary',
    status: 'active',
    productArea: 'Growth',
    organizationSlug: 'studio',
  },
  {
    id: 'p3',
    name: 'Mobile search IA',
    slug: 'mobile-search-ia',
    status: 'paused',
    productArea: 'Platform',
    organizationSlug: 'studio',
  },
  {
    id: 'p4',
    name: 'Support ticket synthesis',
    slug: 'support-synthesis',
    status: 'active',
    productArea: 'Support',
    organizationSlug: 'studio',
  },
  {
    id: 'p5',
    name: 'Pricing comprehension',
    slug: 'pricing-comprehension',
    status: 'complete',
    productArea: 'Commerce',
    organizationSlug: 'studio',
  },
];

export default function PortfolioHomeDemoPage() {
  return <HomeProjectsView projects={DEMO_PROJECTS} />;
}
