import { redirect } from 'next/navigation';

// Old bookmarks open the same companion in the chat editor.
export default function OutfitLink({ searchParams }: { searchParams: Record<string,string> }) {
  const params = new URLSearchParams({ edit:'appearance' });
  for (const key of ['pet','session','group']) if (searchParams[key]) params.set(key,searchParams[key]);
  redirect('/?' + params);
}
