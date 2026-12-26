import { Mail, Phone } from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@steward-apps/ui";

type Pictured = { name: string; profileImage?: string | null; profileImageUrl?: string | null };

export function PersonAvatar({ person, className }: { person: Pictured; className?: string }) {
  const src = person.profileImage || person.profileImageUrl;
  return (
    <Avatar className={className}>
      {src && <AvatarImage src={src} alt="" className="object-cover" />}
      <AvatarFallback>{person.name.charAt(0).toUpperCase()}</AvatarFallback>
    </Avatar>
  );
}

const CONTACT = "flex min-h-11 w-fit items-center gap-2 break-all text-sm font-medium text-link hover:underline";

export function PhoneLink({ number, note }: { number: string; note?: string }) {
  return (
    <a href={`tel:${number}`} className={CONTACT}>
      <Phone className="size-4 shrink-0" aria-hidden />
      {number}
      {note && <span className="font-normal text-muted">({note})</span>}
    </a>
  );
}

export function EmailLink({ address }: { address: string }) {
  return (
    <a href={`mailto:${address}`} className={CONTACT}>
      <Mail className="size-4 shrink-0" aria-hidden />
      {address}
    </a>
  );
}
