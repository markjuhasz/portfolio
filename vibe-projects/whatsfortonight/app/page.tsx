import { redirect } from 'next/navigation';

/** Default app entry → Browse hub (Tonight). */
export default function HomePage() {
  redirect('/browse/tonight');
}
