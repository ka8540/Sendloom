import { canonicalizeLinkedInProfileUrl } from "@/services/prospects/linkedin-profile-url";

export const NOTE_LIMIT = 300;

// Keep paste and autofill within the same UTF-16 limit as the textarea.
export function limitNote(text: string) {
  return text.slice(0, NOTE_LIMIT).replace(/[\uD800-\uDBFF]$/, "");
}

export function linkedInDestination(url: string, name: string, company: string) {
  const profile = canonicalizeLinkedInProfileUrl(url);
  if (profile) return { label: "View profile", href: profile.linkedinUrl };
  return {
    label: "Find profile",
    href:
      "https://www.linkedin.com/search/results/people/?keywords=" +
      encodeURIComponent([name.trim(), company.trim()].filter(Boolean).join(" "))
  };
}

export function personalizeNote(firstName: string, body: string) {
  const name = firstName.trim();
  const hello = name && name.length <= 45 ? "Hi " + name + "! " : "Hi! ";
  return limitNote(hello + body);
}

export function starterNote(role: string, company: string) {
  const org = company.trim() && company.length <= 85 ? company.trim() : "your company";
  const intro = "I’m exploring opportunities at " + org + ". ";
  if (/recruit|talent acquisition|sourcer/i.test(role))
    return intro + "Could we connect? I’d love to hear which teams you’re hiring for.";
  if (/\b(hr|hrbp)\b|human resources?|people (operations|partner)/i.test(role))
    return intro + "Would you be open to connecting and pointing me to the right recruiting team?";
  if (/manager|director|head of|\bvp\b/i.test(role))
    return (
      intro +
      "I’d love to connect and hear what your team is working on and what you look for in new teammates."
    );
  if (/engineer|developer|programmer/i.test(role))
    return (
      "I’m curious about engineering at " +
      org +
      ". Could we connect? I’d love to hear about a technical challenge your team has been working on."
    );
  return intro + "I’d love to connect and learn about your experience on the team.";
}
