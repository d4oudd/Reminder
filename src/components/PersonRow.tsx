import { nameOf, Profile } from "@/lib/profiles";
import { Avatar } from "./Avatar";

export function PersonRow({ person, children }: { person?: Profile; children?: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-3">
      <Avatar name={person ? nameOf(person) : "?"} url={person?.avatarUrl} />
      <div className="min-w-0 flex-1">
        <p className="break-words text-xl font-bold">{person ? nameOf(person) : "…"}</p>
        <p className="break-all text-slate-600">{person && `@${person.username}`}</p>
      </div>
      {children}
    </div>
  );
}
