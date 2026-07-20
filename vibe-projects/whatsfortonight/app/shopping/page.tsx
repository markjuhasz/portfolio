import { permanentRedirect } from 'next/navigation';

export default function ShoppingIndexPage() {
  permanentRedirect('/shopping/list');
}
