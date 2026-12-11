import { Card, PageTitle } from "@/components/ui";

export default function TodayPage() {
  return (
    <>
      <PageTitle title="Today" sub="Your plan is being set up." />
      <Card>
        <p className="font-bold">Nothing to do yet</p>
        <p className="mt-1 text-sm text-ink-soft">The daily plan arrives in the next build step.</p>
      </Card>
    </>
  );
}
