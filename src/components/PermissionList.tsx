import { Permission, PERMISSIONS } from "@/lib/family";

export function PermissionList({ value, onToggle }: { value: Set<Permission>; onToggle: (key: Permission) => void }) {
  return (
    <fieldset className="grid gap-1">
      <legend className="font-semibold">What this person can see</legend>
      {PERMISSIONS.map(([key, label]) => (
        <label key={key} className="flex min-h-11 items-center gap-3">
          <input type="checkbox" className="size-6! min-h-0! w-6!" checked={value.has(key)} onChange={() => onToggle(key)} />{label}
        </label>
      ))}
    </fieldset>
  );
}
