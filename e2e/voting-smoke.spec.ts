import { expect, type Page, test } from "@playwright/test";
import { eq } from "drizzle-orm";
import { createDb, type Database } from "../src/db";
import { candidates, events, titles } from "../src/db/schema";

const TINY_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

function getTestDbUrl(): string {
  const url =
    process.env.TEST_DATABASE_URL?.trim() ||
    process.env.DATABASE_URL_UNPOOLED?.trim() ||
    process.env.DATABASE_URL?.trim();

  if (!url) {
    throw new Error(
      "TEST_DATABASE_URL, DATABASE_URL_UNPOOLED, or DATABASE_URL must be set for Playwright E2E tests.",
    );
  }
  return url;
}

async function restoreFeaturedEvent(
  db: Database,
  previousFeaturedId: string | null,
) {
  await db
    .update(events)
    .set({ isFeatured: false })
    .where(eq(events.isFeatured, true));
  if (previousFeaturedId) {
    await db
      .update(events)
      .set({ isFeatured: true })
      .where(eq(events.id, previousFeaturedId));
  }
}

async function withFeaturedEventCleanup(
  fn: (ctx: {
    db: Database;
    setCreatedEventId: (id: string | null) => void;
  }) => Promise<void>,
) {
  const db = createDb(getTestDbUrl());
  let createdEventId: string | null = null;
  let previousFeaturedId: string | null = null;

  try {
    const [prev] = await db
      .select({ id: events.id })
      .from(events)
      .where(eq(events.isFeatured, true))
      .limit(1);
    previousFeaturedId = prev?.id ?? null;

    await fn({
      db,
      setCreatedEventId(id) {
        createdEventId = id;
      },
    });
  } finally {
    if (createdEventId) {
      await db.delete(events).where(eq(events.id, createdEventId));
    }
    await restoreFeaturedEvent(db, previousFeaturedId);
    await db.$client.end?.();
  }
}

async function expectNoRemainingVotesOrTallyUi(page: Page) {
  const bodyText = await page.locator("main").innerText();
  expect(bodyText).not.toMatch(
    /remaining votes?|votes? left|ip limit|vote count/i,
  );
}

async function expectAlreadyVotedState(page: Page) {
  await expect(
    page.getByRole("heading", { name: /thank you, you've already voted/i }),
  ).toBeVisible();
  await expect(page.getByRole("timer")).toHaveCount(0);
  await expectNoRemainingVotesOrTallyUi(page);
}

test.describe("HelloCrown smoke E2E", () => {
  test("Voter previews Candidates with countdown, submits a complete Ballot once open, and sees already-voted state without countdown on reload", async ({
    browser,
  }) => {
    const suffix = Date.now();
    const eventName = `E2E Voter Smoke ${suffix}`;
    const context = await browser.newContext();
    const page = await context.newPage();

    try {
      await withFeaturedEventCleanup(async ({ db, setCreatedEventId }) => {
        await db
          .update(events)
          .set({ isFeatured: false })
          .where(eq(events.isFeatured, true));

        const now = Date.now();
        const [createdEvent] = await db
          .insert(events)
          .values({
            name: eventName,
            isFeatured: true,
            startsAt: new Date(now + 60 * 60 * 1000),
            endsAt: new Date(now + 2 * 60 * 60 * 1000),
            manualState: null,
            hasOpenedVoting: false,
          })
          .returning();
        setCreatedEventId(createdEvent.id);

        const [kingTitle, queenTitle] = await db
          .insert(titles)
          .values([
            {
              eventId: createdEvent.id,
              name: "King",
              gender: "male",
              sortOrder: 0,
            },
            {
              eventId: createdEvent.id,
              name: "Queen",
              gender: "female",
              sortOrder: 1,
            },
          ])
          .returning();

        await db.insert(candidates).values([
          {
            eventId: createdEvent.id,
            name: "Bob Candidate",
            rollNo: `E2E-M1-${suffix}`,
            gender: "male",
            photoKey: `e2e/${createdEvent.id}/bob.png`,
            photoUrl: `data:image/png;base64,${TINY_PNG.toString("base64")}`,
          },
          {
            eventId: createdEvent.id,
            name: "Charlie Candidate",
            rollNo: `E2E-M2-${suffix}`,
            gender: "male",
            photoKey: `e2e/${createdEvent.id}/charlie.png`,
            photoUrl: `data:image/png;base64,${TINY_PNG.toString("base64")}`,
          },
          {
            eventId: createdEvent.id,
            name: "Alice Candidate",
            rollNo: `E2E-F1-${suffix}`,
            gender: "female",
            photoKey: `e2e/${createdEvent.id}/alice.png`,
            photoUrl: `data:image/png;base64,${TINY_PNG.toString("base64")}`,
          },
        ]);

        // 1. Preview state before scheduled start time
        await page.goto("/");
        await expect(
          page.getByRole("heading", { name: eventName }),
        ).toBeVisible();
        await expect(page.getByRole("timer")).toContainText(/voting opens in/i);
        await expect(page.getByText(/preview only/i)).toBeVisible();
        await expect(page.getByText("Bob Candidate")).toBeVisible();
        await expect(page.getByText("Alice Candidate")).toBeVisible();
        await expect(
          page.getByRole("button", { name: /submit ballot/i }),
        ).toHaveCount(0);
        await expectNoRemainingVotesOrTallyUi(page);

        // 2. Open voting and reload
        await db
          .update(events)
          .set({
            startsAt: new Date(now - 5 * 60 * 1000),
            endsAt: new Date(now + 60 * 60 * 1000),
            manualState: "open",
            hasOpenedVoting: true,
          })
          .where(eq(events.id, createdEvent.id));

        await page.reload();
        await expect(page.getByRole("timer")).toContainText(
          /voting closes in/i,
        );

        const progressbar = page.getByRole("progressbar", {
          name: /ballot selection progress/i,
        });
        await expect(progressbar).toHaveAttribute("aria-valuenow", "0");
        await expect(progressbar).toHaveAttribute("aria-valuemax", "2");
        await expect(page.getByText("0 / 2 titles selected")).toBeVisible();

        const submitButton = page.getByRole("button", {
          name: /submit ballot/i,
        });
        await expect(submitButton).toBeDisabled();

        // Select King candidate
        const kingSection = page.locator(
          `fieldset[data-title-id="${kingTitle.id}"]`,
        );
        await kingSection.getByText("Bob Candidate").click();
        await expect(progressbar).toHaveAttribute("aria-valuenow", "1");
        await expect(page.getByText("1 / 2 titles selected")).toBeVisible();
        await expect(submitButton).toBeDisabled();

        // Select Queen candidate
        const queenSection = page.locator(
          `fieldset[data-title-id="${queenTitle.id}"]`,
        );
        await queenSection.getByText("Alice Candidate").click();
        await expect(progressbar).toHaveAttribute("aria-valuenow", "2");
        await expect(page.getByText("2 / 2 titles selected")).toBeVisible();
        await expect(submitButton).toBeEnabled();

        // Submit ballot -> confirmation with countdown hidden
        await submitButton.click();
        await expectAlreadyVotedState(page);

        // Reload -> persists already-voted state, countdown hidden, no remaining-votes UI
        await page.reload();
        await expectAlreadyVotedState(page);
      });
    } finally {
      await context.close();
    }
  });

  test("Admin signs in, creates an Event with preset and custom Titles, uploads Candidate photos, toggles voting ON, verifies live private counts, and deletes the Event", async ({
    browser,
  }) => {
    const adminEmail = process.env.E2E_ADMIN_EMAIL?.trim();
    const adminPassword = process.env.E2E_ADMIN_PASSWORD?.trim();
    test.skip(
      !adminEmail || !adminPassword,
      "Set E2E_ADMIN_EMAIL and E2E_ADMIN_PASSWORD to run the Admin E2E smoke test.",
    );

    const suffix = Date.now();
    const eventName = `E2E Admin Smoke ${suffix}`;
    const adminContext = await browser.newContext();
    const adminPage = await adminContext.newPage();

    try {
      await withFeaturedEventCleanup(async ({ setCreatedEventId }) => {
        // 1. Sign in as Admin
        await adminPage.goto("/admin/login");
        await adminPage.getByLabel("Email").fill(adminEmail!);
        await adminPage.getByLabel("Password").fill(adminPassword!);
        await adminPage.getByRole("button", { name: /sign in/i }).click();
        await expect(adminPage).toHaveURL(/\/admin$/);
        await expect(
          adminPage.getByRole("heading", { name: "Events" }),
        ).toBeVisible();

        // 2. Navigate to /admin/create and create Event with preset (King, Queen) + custom (Best Smile) Titles
        await adminPage
          .getByRole("link", { name: /create event/i })
          .first()
          .click();
        await expect(adminPage).toHaveURL(/\/admin\/create$/);
        await adminPage.getByLabel("Event name").fill(eventName);
        await adminPage.getByLabel(/King/).check();
        await adminPage.getByLabel(/Queen/).check();
        await adminPage.getByLabel("Custom title name").fill("Best Smile");
        await adminPage.getByRole("button", { name: /add custom/i }).click();
        await expect(adminPage.getByText("Best Smile")).toBeVisible();
        await adminPage.getByRole("button", { name: /create event/i }).click();

        // Redirects straight to Event detail page
        await expect(adminPage).toHaveURL(/\/admin\/events\/[0-9a-f-]+$/i);
        const match = adminPage.url().match(/\/admin\/events\/([0-9a-f-]+)$/i);
        setCreatedEventId(match?.[1] ?? null);

        // Temporarily mark as Featured so a Voter can submit a live Ballot
        await adminPage
          .getByRole("switch", { name: /set as featured event/i })
          .click();
        await expect(
          adminPage.getByRole("switch", { name: /featured event/i }),
        ).toHaveAttribute("aria-checked", "true");

        // 3. Upload Candidate photos (one Male, one Female)
        await adminPage.getByRole("button", { name: /add candidate/i }).click();
        const addBobDialog = adminPage.getByRole("dialog");
        await addBobDialog.locator("#new-candidate-name").fill("Bob Photo");
        await addBobDialog
          .locator("#new-candidate-roll-no")
          .fill(`E2E-M-${suffix}`);
        await addBobDialog.locator("#new-candidate-photo").setInputFiles({
          name: "bob.png",
          mimeType: "image/png",
          buffer: TINY_PNG,
        });
        await addBobDialog
          .getByRole("button", { name: /add candidate/i })
          .click();
        await expect(adminPage.getByText("Bob Photo").first()).toBeVisible();

        await adminPage.getByRole("button", { name: /add candidate/i }).click();
        const addAliceDialog = adminPage.getByRole("dialog");
        await addAliceDialog.locator("#new-candidate-name").fill("Alice Photo");
        await addAliceDialog
          .locator("#new-candidate-roll-no")
          .fill(`E2E-F-${suffix}`);
        await addAliceDialog
          .locator("#new-candidate-gender")
          .selectOption("female");
        await addAliceDialog.locator("#new-candidate-photo").setInputFiles({
          name: "alice.png",
          mimeType: "image/png",
          buffer: TINY_PNG,
        });
        await addAliceDialog
          .getByRole("button", { name: /add candidate/i })
          .click();
        await expect(adminPage.getByText("Alice Photo").first()).toBeVisible();

        // 4. Toggle voting ON and verify roster locks
        await adminPage
          .getByRole("switch", { name: /turn voting on/i })
          .click();
        await expect(
          adminPage.getByText("Candidates and Titles are permanently locked"),
        ).toBeVisible();
        await expect(adminPage.getByTestId("total-ballots")).toHaveText("0");

        // 5. Cast a live Ballot as an unauthenticated Voter in a separate context
        const voterContext = await browser.newContext();
        const voterPage = await voterContext.newPage();
        try {
          await voterPage.goto("/");
          await expect(
            voterPage.getByRole("heading", { name: eventName }),
          ).toBeVisible();

          for (const titleName of ["King", "Best Smile"]) {
            const fieldset = voterPage.locator("fieldset", {
              hasText: titleName,
            });
            await fieldset.getByText("Bob Photo").click();
          }
          await voterPage
            .locator("fieldset", { hasText: "Queen" })
            .getByText("Alice Photo")
            .click();

          await voterPage
            .getByRole("button", { name: /submit ballot/i })
            .click();
          await expectAlreadyVotedState(voterPage);
        } finally {
          await voterContext.close();
        }

        // 6. Refresh private results and verify visible independent tallies per Title
        await adminPage
          .getByRole("button", { name: /refresh results/i })
          .click();
        await expect(adminPage.getByTestId("total-ballots")).toHaveText("1");

        for (const [titleName, expectedWinner] of [
          ["King", "Bob Photo"],
          ["Best Smile", "Bob Photo"],
          ["Queen", "Alice Photo"],
        ] as const) {
          const titleSection = adminPage.locator("section", {
            has: adminPage.getByRole("heading", {
              name: titleName,
              exact: true,
            }),
          });
          const winnerRow = titleSection.locator("li", {
            hasText: expectedWinner,
          });
          await expect(winnerRow).toContainText("#1");
          await expect(winnerRow).toContainText(/\b1\s*vote\b/i);
        }

        // 7. Permanently delete the Event from /admin/events/[id]
        await adminPage.getByRole("button", { name: /^delete$/i }).click();
        const dialog = adminPage.getByRole("dialog");
        await expect(dialog).toBeVisible();
        await dialog
          .getByRole("button", { name: /permanently delete/i })
          .click();
        await expect(adminPage).toHaveURL(/\/admin$/);
        await expect(
          adminPage.getByRole("heading", { name: eventName }),
        ).toHaveCount(0);
        setCreatedEventId(null);
      });
    } finally {
      await adminContext.close();
    }
  });
});
