"use client";

import { useCallback, useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { Button, buttonVariants } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { PersonForm } from "@/components/org/person-form";
import { deletePeople, toggleReportViewer } from "@/app/org/actions";
import { PERSON_STATUS_LABELS, ROLE_LEVEL_LABELS, type RoleLevel } from "@/lib/roster/schema";
import type { RosterPerson } from "@/lib/org/queries";

export function RosterTable({ people, locked }: { people: RosterPerson[]; locked: boolean }) {
  const [query, setQuery] = useState("");
  const [editing, setEditing] = useState<RosterPerson | null | "new">(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [pending, startTransition] = useTransition();

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return people;
    return people.filter((p) => [p.full_name, p.title, p.email, p.location].some((s) => s.toLowerCase().includes(q)));
  }, [people, query]);

  const locations = useMemo(() => [...new Set(people.map((p) => p.location).filter(Boolean))].sort(), [people]);
  const close = useCallback(() => setEditing(null), []);

  const toggle = (id: string) =>
    setSelected((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  const onToggleViewer = (p: RosterPerson, value: boolean) =>
    startTransition(async () => {
      const r = await toggleReportViewer(p.id, value);
      if (r.error) toast.error(r.error);
      else toast.success(r.message);
    });

  const onDelete = () =>
    startTransition(async () => {
      const r = await deletePeople([...selected]);
      setConfirmOpen(false);
      if (r.error) toast.error(r.error);
      else {
        toast.success(r.message);
        setSelected(new Set());
      }
    });

  return (
    <div className="grid gap-4">
      <datalist id="roster-locations">
        {locations.map((l) => (
          <option key={l} value={l} />
        ))}
      </datalist>

      <div className="flex flex-wrap items-center gap-2">
        <Input
          type="search"
          placeholder="Search name, title, email, location"
          aria-label="Search roster"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          className="h-10 max-w-sm bg-white"
        />
        <div className="ml-auto flex flex-wrap gap-2">
          {selected.size > 0 && !locked && (
            <Button variant="destructive" size="lg" onClick={() => setConfirmOpen(true)}>
              Remove {selected.size}
            </Button>
          )}
          {!locked && (
            <>
              <Link href="/org/roster/upload" className={buttonVariants({ variant: "outline", size: "lg" })}>
                Upload spreadsheet
              </Link>
              <Button size="lg" onClick={() => setEditing("new")}>
                Add person
              </Button>
            </>
          )}
        </div>
      </div>

      {people.length === 0 ? (
        <div className="grid place-items-center gap-3 rounded-2xl border border-dashed bg-white px-6 py-14 text-center">
          <p className="font-heading text-lg font-bold">No one on your roster yet</p>
          <p className="max-w-md text-sm text-muted-foreground">
            Add the people you&apos;d like to survey — leaders at headquarters and, just as important, managers and staff at your properties.
          </p>
          <Button size="lg" onClick={() => setEditing("new")}>
            Add your first person
          </Button>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-2xl border bg-white">
          <table className="w-full text-sm">
            <thead className="border-b bg-muted/50 text-left text-xs uppercase tracking-wide text-muted-foreground">
              <tr>
                <th className="w-10 px-3 py-2">
                  <span className="sr-only">Select</span>
                </th>
                <th className="px-3 py-2">Name</th>
                <th className="px-3 py-2">Role level</th>
                <th className="px-3 py-2">Location</th>
                <th className="px-3 py-2">Corporate / field</th>
                <th className="px-3 py-2">Status</th>
                <th className="px-3 py-2">Can view report</th>
                <th className="px-3 py-2">
                  <span className="sr-only">Edit</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((p) => (
                <tr key={p.id} className="border-b last:border-0 hover:bg-muted/30">
                  <td className="px-3 py-2">
                    <input
                      type="checkbox"
                      className="size-4"
                      aria-label={`Select ${p.full_name}`}
                      checked={selected.has(p.id)}
                      onChange={() => toggle(p.id)}
                      disabled={locked}
                    />
                  </td>
                  <td className="px-3 py-2">
                    <div className="font-medium">{p.full_name}</div>
                    <div className="text-xs text-muted-foreground">
                      {p.title} · {p.email}
                    </div>
                  </td>
                  <td className="px-3 py-2">{ROLE_LEVEL_LABELS[p.role_level as RoleLevel]}</td>
                  <td className="px-3 py-2">{p.location || <span className="text-muted-foreground">—</span>}</td>
                  <td className="px-3 py-2">
                    <Badge variant="secondary" className="rounded-full">
                      {p.is_field ? "Field" : "Corporate"}
                    </Badge>
                  </td>
                  <td className="px-3 py-2 text-muted-foreground">
                    {p.is_participant ? PERSON_STATUS_LABELS[p.status] ?? p.status : "Report only"}
                  </td>
                  <td className="px-3 py-2">
                    <Switch
                      checked={p.can_view_report}
                      disabled={pending}
                      onCheckedChange={(v) => onToggleViewer(p, !!v)}
                      aria-label={`${p.full_name} can view final report`}
                    />
                  </td>
                  <td className="px-3 py-2 text-right">
                    {!locked && (
                      <Button variant="ghost" size="sm" onClick={() => setEditing(p)} aria-label={`Edit ${p.full_name}`}>
                        Edit
                      </Button>
                    )}
                  </td>
                </tr>
              ))}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={8} className="px-3 py-8 text-center text-muted-foreground">
                    No one matches “{query}”.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      <Sheet open={editing !== null} onOpenChange={(o) => !o && setEditing(null)}>
        <SheetContent side="right" className="w-full overflow-y-auto sm:max-w-md">
          <SheetHeader>
            <SheetTitle className="font-heading text-xl">{editing === "new" ? "Add person" : "Edit person"}</SheetTitle>
            <SheetDescription>Everyone on the roster who takes the survey gets a personal link by email.</SheetDescription>
          </SheetHeader>
          <div className="px-4 pb-6">
            {editing !== null && (
              <PersonForm key={editing === "new" ? "new" : editing.id} person={editing === "new" ? null : editing} onDone={close} />
            )}
          </div>
        </SheetContent>
      </Sheet>

      <Dialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              Remove {selected.size} {selected.size === 1 ? "person" : "people"}?
            </DialogTitle>
            <DialogDescription>They&apos;ll be taken off the roster and lose any report access.</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirmOpen(false)}>
              Cancel
            </Button>
            <Button variant="destructive" onClick={onDelete} disabled={pending}>
              Remove
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
