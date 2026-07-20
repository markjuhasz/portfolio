import { redirect } from 'next/navigation';

export default function MyRecipesRedirectPage() {
  redirect('/browse/saved');
}
