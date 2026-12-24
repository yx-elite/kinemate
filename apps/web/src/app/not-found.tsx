import { NoPage } from "@/components/page/missing";
import AppLayout from "./(app)/layout";

/**
 * Every address with no page, inside the app like any other page. It stands here and not in `(app)`, where a page would have
 * to call `notFound()`: Next.js then sends an empty page and draws it in the browser, so the desktop app's row loses its room.
 */
export default function NotFoundPage() {
  return (
    <AppLayout params={Promise.resolve({})}>
      <NoPage />
    </AppLayout>
  );
}
