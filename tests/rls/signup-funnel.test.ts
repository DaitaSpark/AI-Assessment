import { afterAll, describe, expect, it } from "vitest";
import pg from "pg";
import { randomUUID } from "node:crypto";
import { asAdmin, asAnon, asUser, buildWorld, closePool, expectDenied, rows, withRollback, type Tx, type World } from "./db";

afterAll(closePool);

async function memberList(tx: Tx, associationId: string) {
  await asAdmin(tx);
  const imp = (
    await tx.query(
      `insert into public.association_member_imports (association_id, file_name, storage_path, status)
       values ($1, 'm.csv', 'x', 'completed') returning id`,
      [associationId],
    )
  ).rows[0].id;
  await tx.query(
    `insert into public.association_members (association_id, import_id, org_name, normalized_name, member_id, email_domain) values
      ($1, $2, 'Peachtree Hospitality, LLC', 'peachtree hospitality', 'ihgoa-1', 'peachtree.example'),
      ($1, $2, 'Summit Hotel Partners Inc.', 'summit hotel partners', 'ihgoa-2', 'summit.example'),
      ($1, $2, 'Blue Ridge Lodging Group', 'blue ridge lodging', 'ihgoa-3', 'blueridge.example')`,
    [associationId, imp],
  );
}

async function match(tx: Tx, associationId: string, normalized: string, memberRef = "", domain = "") {
  return rows<{ org_name: string; match_status: string; reason: string; score: number }>(
    tx,
    "select org_name, match_status, reason, score from public.match_signup_member($1, $2, $3, $4)",
    [associationId, normalized, memberRef, domain],
  );
}

async function insertSignup(tx: Tx, associationId: string, p: { name: string; normalized: string; memberRef?: string; domain?: string; email?: string }) {
  return (
    await tx.query(
      `insert into public.signups (association_id, org_name, normalized_name, member_ref, email_domain, submitter_name, submitter_email,
         point_person_name, point_person_email, match_status)
       values ($1, $2, $3, $4, $5, 'Sam', $6, 'Pat Point', $6, 'matched') returning id`,
      [associationId, p.name, p.normalized, p.memberRef ?? null, p.domain ?? null, p.email ?? `pp-${randomUUID().slice(0, 6)}@test.invalid`],
    )
  ).rows[0].id as string;
}

async function tiers(tx: Tx, associationId: string, spec: [number | null, number][]) {
  for (const [i, [max, price]] of spec.entries()) {
    await tx.query(
      "insert into public.pricing_tiers (association_id, sort_order, label, max_orgs, price_cents) values ($1, $2, $3, $4, $5)",
      [associationId, i + 1, `T${i + 1}`, max, price],
    );
  }
}

async function enroll(tx: Tx, signupId: string, actor?: string) {
  return (await tx.query("select public.enroll_signup($1, $2) as r", [signupId, actor ?? null])).rows[0].r;
}

describe("membership verification (match_signup_member)", () => {
  it("matches exact normalized names and corroborated member ids; fuzzy otherwise; never auto-approves fuzzy", () =>
    withRollback(async (tx) => {
      const w = await buildWorld(tx);
      await memberList(tx, w.assocA);

      const exact = await match(tx, w.assocA, "peachtree hospitality");
      expect(exact[0]).toMatchObject({ org_name: "Peachtree Hospitality, LLC", match_status: "matched", reason: "exact_name" });

      const byId = await match(tx, w.assocA, "summit hotel partners group", "ihgoa-2");
      expect(byId[0]).toMatchObject({ match_status: "matched", reason: "member_id" });

      // guessed member id with an unrelated name -> human review
      const idMismatch = await match(tx, w.assocA, "totally different company", "ihgoa-2");
      expect(idMismatch[0]).toMatchObject({ match_status: "fuzzy", reason: "member_id_name_mismatch" });

      const similar = await match(tx, w.assocA, "blue ridge lodgings");
      expect(similar[0]).toMatchObject({ org_name: "Blue Ridge Lodging Group", match_status: "fuzzy", reason: "similar_name" });

      const sameDomain = await match(tx, w.assocA, "xyz hotel co", "", "summit.example");
      expect(sameDomain[0]).toMatchObject({ org_name: "Summit Hotel Partners Inc.", match_status: "fuzzy", reason: "same_domain" });

      expect(await match(tx, w.assocA, "nothing like anything")).toEqual([]);
      // other associations' member lists are never consulted
      expect(await match(tx, w.assocB, "peachtree hospitality")).toEqual([]);
    }));

  it("is not callable by signed-in users or anon", () =>
    withRollback(async (tx) => {
      const w = await buildWorld(tx);
      await asUser(tx, w.users.superAdmin);
      await expectDenied(tx, "select * from public.match_signup_member($1, 'x', '', '')", [w.assocA]);
      await expectDenied(tx, "select public.enroll_signup(gen_random_uuid(), null)");
      await asAnon(tx);
      await expectDenied(tx, "select * from public.match_signup_member($1, 'x', '', '')", [w.assocA]);
    }));
});

describe("enrollment (enroll_signup)", () => {
  async function world(tx: Tx): Promise<World> {
    const w = await buildWorld(tx);
    await asAdmin(tx);
    // buildWorld's orgs already hold sequence 1-2 in assoc A; tiers: 3 free, then 1 at $500, then $1000 unlimited
    await tiers(tx, w.assocA, [[3, 0], [1, 50000], [null, 100000]]);
    return w;
  }

  it("assigns sequence + tier by enrollment order, holds paid tiers for payment", () =>
    withRollback(async (tx) => {
      const w = await world(tx);
      const r3 = await enroll(tx, await insertSignup(tx, w.assocA, { name: "Three", normalized: "three" }));
      expect(r3).toMatchObject({ result: "enrolled", enrollment_seq: 3, tier_label: "T1", price_cents: 0, payment_status: "not_required", status: "active" });
      const r4 = await enroll(tx, await insertSignup(tx, w.assocA, { name: "Four", normalized: "four" }));
      expect(r4).toMatchObject({ enrollment_seq: 4, tier_label: "T2", price_cents: 50000, payment_status: "awaiting_approval", status: "awaiting_payment" });
      const r5 = await enroll(tx, await insertSignup(tx, w.assocA, { name: "Five", normalized: "five" }));
      expect(r5).toMatchObject({ enrollment_seq: 5, tier_label: "T3", price_cents: 100000 });

      const s = await rows(tx, "select review_status from public.signups where organization_id = $1", [r3.organization_id]);
      expect(s[0].review_status).toBe("auto_approved");
    }));

  it("detects duplicates by name, member id and email domain", () =>
    withRollback(async (tx) => {
      const w = await world(tx);
      const first = await enroll(tx, await insertSignup(tx, w.assocA, { name: "Acme Hotels", normalized: "acme hotels", memberRef: "m-9", domain: "acme.example" }));
      expect(first.result).toBe("enrolled");
      for (const dup of [
        { name: "ACME HOTELS LLC", normalized: "acme hotels" },
        { name: "Different Name", normalized: "different name", memberRef: "m-9" },
        { name: "Another Name", normalized: "another name", domain: "acme.example" },
      ]) {
        const r = await enroll(tx, await insertSignup(tx, w.assocA, dup));
        expect(r).toMatchObject({ result: "duplicate", organization_id: first.organization_id, point_person_name: "Pat Point" });
      }
      // same name in a different association is not a duplicate
      await tiers(tx, w.assocB, [[null, 0]]);
      const other = await enroll(tx, await insertSignup(tx, w.assocB, { name: "Acme Hotels", normalized: "acme hotels" }));
      expect(other.result).toBe("enrolled");
    }));

  it("closes enrollment when a capped final tier is full, and records the approving reviewer", () =>
    withRollback(async (tx) => {
      const w = await buildWorld(tx);
      await asAdmin(tx);
      await tiers(tx, w.assocA, [[3, 0]]); // 2 orgs exist; room for exactly one more
      const ok = await enroll(tx, await insertSignup(tx, w.assocA, { name: "Last", normalized: "last" }), w.users.superAdmin);
      expect(ok.result).toBe("enrolled");
      const full = await enroll(tx, await insertSignup(tx, w.assocA, { name: "Too late", normalized: "too late" }));
      expect(full.result).toBe("enrollment_closed");

      const s = await rows(tx, "select review_status, reviewed_by from public.signups where organization_id = $1", [ok.organization_id]);
      expect(s[0]).toEqual({ review_status: "approved", reviewed_by: w.users.superAdmin });
      const audit = await rows(tx, "select actor_user_id from public.audit_log where entity = 'organizations' and entity_id = $1 and action = 'insert'", [ok.organization_id]);
      expect(audit[0].actor_user_id).toBe(w.users.superAdmin);
    }));
});

describe("payments (set_payment_status)", () => {
  it("only super admins set payment; paid/waived releases the hold", () =>
    withRollback(async (tx) => {
      const w = await buildWorld(tx);
      await asAdmin(tx);
      await tiers(tx, w.assocA, [[2, 0], [null, 50000]]);
      const r = await enroll(tx, await insertSignup(tx, w.assocA, { name: "Paid Co", normalized: "paid co" }));
      expect(r.status).toBe("awaiting_payment");

      await asUser(tx, w.users.assocAdminA);
      await expectDenied(tx, "select public.set_payment_status($1, 'paid')", [r.organization_id]);

      await asUser(tx, w.users.superAdmin);
      const sent = (await tx.query("select public.set_payment_status($1, 'invoice_sent', 'invoice', 'INV-1', 'net 30') as r", [r.organization_id])).rows[0].r;
      expect(sent).toMatchObject({ activated: false, status: "awaiting_payment", payment_status: "invoice_sent" });
      const paid = (await tx.query("select public.set_payment_status($1, 'paid', 'invoice', 'INV-1', 'received') as r", [r.organization_id])).rows[0].r;
      expect(paid).toMatchObject({ activated: true, status: "active", payment_status: "paid" });

      const audit = await rows(tx, "select actor_user_id, after->>'payment_status' as ps from public.audit_log where entity = 'organizations' and entity_id = $1 and action = 'update' order by id", [r.organization_id]);
      expect(audit.map((a) => a.ps)).toEqual(["invoice_sent", "paid"]);
      expect(audit.every((a) => a.actor_user_id === w.users.superAdmin)).toBe(true);
    }));
});

describe("signups RLS", () => {
  it("reviewers read their association's sign-ups; nobody writes directly", () =>
    withRollback(async (tx) => {
      const w = await buildWorld(tx);
      await asAdmin(tx);
      const a = await insertSignup(tx, w.assocA, { name: "A sign-up", normalized: "a signup" });
      const b = await insertSignup(tx, w.assocB, { name: "B sign-up", normalized: "b signup" });
      const q = "select id from public.signups where id = any($1)";

      await asUser(tx, w.users.superAdmin);
      expect((await rows(tx, q, [[a, b]])).length).toBe(2);
      await asUser(tx, w.users.assocAdminA);
      expect((await rows(tx, q, [[a, b]])).map((r) => r.id)).toEqual([a]);
      await asUser(tx, w.users.orgAdminA1);
      expect(await rows(tx, q, [[a, b]])).toEqual([]);

      await asUser(tx, w.users.superAdmin);
      await expectDenied(tx, "update public.signups set review_status = 'approved' where id = $1", [a]);
      await asAnon(tx);
      await expectDenied(tx, "select id from public.signups limit 1");
    }));
});

describe("race safety", () => {
  it("concurrent enrollments get unique, gapless sequence numbers and correct tiers", async () => {
    const url = process.env.SUPABASE_DB_URL!;
    const setup = new pg.Client({ connectionString: url });
    await setup.connect();
    const slug = `rls-race-${randomUUID().slice(0, 8)}`;
    const assoc = (await setup.query("insert into public.associations (name, slug) values ('Race test', $1) returning id", [slug])).rows[0].id;
    try {
      await setup.query(
        "insert into public.pricing_tiers (association_id, sort_order, label, max_orgs, price_cents) values ($1,1,'Free',3,0),($1,2,'Paid',null,1000)",
        [assoc],
      );
      const N = 8;
      const ids: string[] = [];
      for (let i = 0; i < N; i++) {
        ids.push(
          (
            await setup.query(
              `insert into public.signups (association_id, org_name, normalized_name, submitter_name, submitter_email, point_person_name, point_person_email, match_status)
               values ($1, $2, $3, 'S', 's@test.invalid', 'P', $4, 'matched') returning id`,
              [assoc, `Org ${i}`, `org ${i}`, `p${i}@test.invalid`],
            )
          ).rows[0].id,
        );
      }
      const clients = await Promise.all(
        ids.map(async () => {
          const c = new pg.Client({ connectionString: url });
          await c.connect();
          return c;
        }),
      );
      try {
        const results = await Promise.all(ids.map((id, i) => clients[i].query("select public.enroll_signup($1) as r", [id]).then((r) => r.rows[0].r)));
        const seqs = results.map((r) => r.enrollment_seq).sort((a, b) => a - b);
        expect(seqs).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
        for (const r of results) expect(r.tier_label).toBe(r.enrollment_seq <= 3 ? "Free" : "Paid");
      } finally {
        await Promise.all(clients.map((c) => c.end()));
      }
    } finally {
      await setup.query("delete from public.organizations where association_id = $1", [assoc]);
      await setup.query("delete from public.associations where id = $1", [assoc]);
      await setup.end();
    }
  });
});
