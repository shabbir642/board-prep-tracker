import { notFound } from "next/navigation";
import { Suspense } from "react";
import { SubjectView } from "@/components/SubjectView";
import { SUBJECT_IDS, type SubjectId } from "@/data/subjects";

export function generateStaticParams() {
  return SUBJECT_IDS.map((id) => ({ id }));
}

async function Subject({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!SUBJECT_IDS.includes(id as SubjectId)) notFound();
  return <SubjectView id={id as SubjectId} />;
}

export default function SubjectPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={null}>
      <Subject params={params} />
    </Suspense>
  );
}
