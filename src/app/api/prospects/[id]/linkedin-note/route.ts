import { NextResponse } from "next/server";
import { requireApiUser } from "@/lib/api-auth";
import { prisma } from "@/lib/db";
import { env } from "@/lib/env";
import { getLinkedInNote } from "@/services/prospects/linkedin-note";

export const runtime = "nodejs";

export async function POST(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!env.PROSPECT_GRAPH_ENABLED) {
    return NextResponse.json({ error: "Discover is unavailable." }, { status: 404 });
  }
  const auth = await requireApiUser("aiEnhance");
  if (auth.response) return auth.response;

  const { id } = await params;
  const userId = auth.user.id;
  // Use only the caller's saved person. Email deliverability is unrelated to LinkedIn.
  const person = await prisma.prospectPerson.findFirst({
    where: { id, userId, company: { userId } },
    select: {
      companyId: true,
      currentTitle: true,
      normalizedTitle: true,
      company: { select: { name: true } },
      position: { select: { displayName: true } }
    }
  });
  if (!person) return NextResponse.json({ error: "Person not found." }, { status: 404 });
  const body = await getLinkedInNote({
    userId,
    companyId: person.companyId,
    company: person.company.name.trim(),
    role: person.currentTitle?.trim() || person.normalizedTitle?.trim() || person.position.displayName.trim()
  }).catch(() => null);
  // The client can still offer a local draft and profile when AI or Redis is offline.
  return NextResponse.json({ body }, { headers: { "Cache-Control": "private, no-store" } });
}
